//DECK IMPORT
//Turns a decklist into saved cards that have their text filled in, for the Import/Save tab.
//The cards are made without opening them, so the card being edited isn't affected. Each one is a copy of the new card that
//the page started with (newCardTemplate in creator-23.js), so it uses the default frame.
window.DeckImport = window.DeckImport || (function() {
	const batchSize = 75; //the most that Scryfall allows
	const batchDelay = 600; //milliseconds. Scryfall allows 2 of these requests per second
	const headings = /^(about|deck|main ?(deck|board)|commanders?|companions?|side ?board|maybe ?board|considering|creatures?|instants?|sorcer(y|ies)|artifacts?|enchantments?|planeswalkers?|battles?|lands?|spells|other( spells)?|tokens?)\s*(\(\d+\)|\[\d+\])?\s*:?$/i;

	//Returns the name of each different card. Quantities and printings don't matter, because the text is the same
	function parse(list) {
		const names = new Map();
		list.split(/\r?\n/).forEach(line => {
			line = line.trim();
			if (!line || /^(\/\/|#)/.test(line) || headings.test(line) || /^name /i.test(line)) {return;}
			line = line.replace(/^SB:\s*/i, '').replace(/^\d{1,3}x?\s+/i, '');
			//anything that deck websites add after the name: *F* ^tag^ [category] <printing> #tag
			line = line.replace(/\s+(\*[^*]+\*|\^.*\^|\[.*\]|<.*>|#.*)(?=\s|$)/g, '');
			//(SET) 123
			line = line.replace(/\s+\([a-z0-9]{2,6}\)(\s+\S+)?$/i, '');
			//Scryfall finds cards with two names by the first one
			const name = line.split('/')[0].trim();
			if (name && !names.has(name.toLowerCase())) {names.set(name.toLowerCase(), name);}
		});
		return [...names.values()];
	}

	//Returns {cards, notFound}
	async function lookUp(names, progress) {
		const cards = [];
		const notFound = [];
		for (var i = 0; i < names.length; i += batchSize) {
			if (i) {await new Promise(resolve => setTimeout(resolve, batchDelay));}
			progress(`Looking up cards on Scryfall (${i} of ${names.length})...`);
			var response;
			try {
				response = await fetch('https://api.scryfall.com/cards/collection', {
					method: 'POST',
					headers: {'Content-Type':'application/json', 'Accept':'application/json'},
					body: JSON.stringify({identifiers:names.slice(i, i + batchSize).map(name => ({name:name}))})
				});
			} catch (error) {
				throw new Error('Scryfall could not be reached. Please check your internet connection.');
			}
			if (response.status == 429) {throw new Error('Scryfall is receiving too many requests from you. Please wait a minute, then try again.');}
			if (!response.ok) {throw new Error('Scryfall sent an unexpected response (' + response.status + ').');}
			const result = await response.json();
			cards.push(...result.data);
			notFound.push(...(result.not_found || []).map(item => item.name));
		}
		return {cards, notFound};
	}

	//One entry for each saved card to make. Cards with several faces or halves become several cards
	function facesOf(card) {
		const faces = [];
		processScryfallCard(card, faces);
		//some printings have the same card on both sides
		return faces.filter((face, index) => faces.findIndex(other => other.name == face.name) == index);
	}

	//The standard planeswalker frame, from packPlaneswalkerRegular.js
	function planeswalkerTemplate(template) {
		const card = structuredClone(template.card);
		const text = (name, x, y, width, height, size, others) => ({name:name, text:'', x:x, y:y, width:width, height:height, size:size, ...others});
		Object.assign(card, {
			version: 'planeswalkerRegular',
			onload: '/js/frames/versionPlaneswalker.js',
			framePack: 'PlaneswalkerRegular',
			marginPack: null,
			frames: [],
			//see resetCardIrregularities
			width: getStandardWidth(), height: getStandardHeight(), marginX: 0, marginY: 0, margins: false, landscape: false,
			bottomInfoTranslate: {x:0, y:0}, bottomInfoRotate: 0, bottomInfoZoom: 1, bottomInfoColor: 'white',
			hideBottomInfoBorder: false, showsFlavorBar: true,
			bottomInfo: structuredClone(template.bottomInfo),
			artBounds: {x:0.068, y:0.101, width:0.864, height:0.8143},
			setSymbolBounds: {x:0.9227, y:0.5891, width:0.12, height:0.0381, vertical:'center', horizontal:'right'},
			watermarkBounds: {x:0.5, y:0.7762, width:0.75, height:0.2305},
			text: {
				mana: {name:'Mana Cost', text:'', y:0.0481, width:0.9292, height:71/2100, oneLine:true, size:71/1638, align:'right', shadowX:-0.001, shadowY:0.0029, manaCost:true, manaSpacing:0},
				title: text('Title', 0.0867, 0.0372, 0.8267, 0.0548, 0.0381, {oneLine:true, font:'belerenb'}),
				type: text('Type', 0.0867, 0.5625, 0.8267, 0.0548, 0.0324, {oneLine:true, font:'belerenb'}),
				ability0: text('Ability 1', 0.18, 0.6239, 0.7467, 0.0972, 0.0353),
				ability1: text('Ability 2', 0.18, 0, 0.7467, 0.0972, 0.0353),
				ability2: text('Ability 3', 0.18, 0, 0.7467, 0.0972, 0.0353),
				ability3: text('Ability 4', 0.18, 0, 0.7467, 0, 0.0353),
				loyalty: text('Loyalty', 0.806, 0.902, 0.14, 0.0372, 0.0372, {font:'belerenbsc', oneLine:true, align:'center', color:'white'})
			}
		});
		//the same fit as resetSetSymbol
		const {width, height, custom} = template.setSymbol;
		if (width && height) {
			const bounds = card.setSymbolBounds;
			const zoom = custom?.zoom ? custom.zoom / 100 : Math.min(bounds.width * card.width / width, bounds.height * card.height / height);
			card.setSymbolZoom = zoom;
			card.setSymbolX = custom?.x != null ? custom.x / card.width : bounds.x - width * zoom / card.width;
			card.setSymbolY = custom?.y != null ? custom.y / card.height : bounds.y - height * zoom / card.height / 2;
		}
		return card;
	}

	//Other packs keep the images of the default frame
	function canColor(card) {
		return Boolean(autoFrameStyles[card.framePack] && card.text.mana && card.text.type);
	}
	function isPlaneswalker(face) {
		return /\bPlaneswalker\b/.test(face.type_line || '');
	}
	function fillPlaneswalker(card, face) {
		const abilities = planeswalkerAbilitiesOf(face);
		card.text.loyalty.text = face.loyalty || '';
		for (var i = 0; i < 4; i ++) {
			card.text['ability' + i].text = curlyQuotes(abilities[i]?.text || '');
			card.text['ability' + i].height = abilities[i] ? 0.2915 / abilities.length : 0;
		}
		//versionPlaneswalker.js works out the rest when the card is opened
		card.planeswalker = {abilities:[0, 1, 2, 3].map(index => abilities[index]?.cost || ''), abilityAdjust:[0, 0, 0, 0], count:abilities.length, x:0.1167, width:0.8094};
	}
	//The standard planeswalker frame images, topmost first
	function planeswalkerLayers(colors, manaCost) {
		const names = {W:'White', U:'Blue', B:'Black', R:'Red', G:'Green', M:'Multicolored', A:'Artifact'};
		const folder = '/img/frames/planeswalker/regular/planeswalker';
		const rightHalf = {src:'/img/frames/maskRightHalf.png', name:'Right Half'};
		const pinline = {src:folder + 'MaskPinline.png', name:'Pinline'};
		const layer = (letter, ...masks) => ({name:names[letter] + ' Frame', src:folder + 'Frame' + letter + '.png', masks:masks});
		//puts pairs of colors in their usual order
		const {pinline:left, pinlineRight:right} = cardFrameProperties(colors, manaCost, 'Planeswalker', '');
		if (!right) {return [layer(left)];}
		return [layer(right, pinline, rightHalf), layer(left, pinline), layer('M')];
	}
	//The colors of a card that has a mana cost (or is a land) come from its text, like in the Card Creator.
	//The back of a double-faced card has neither, but Scryfall knows its colors
	function colorsOf(target, face, card) {
		if (target.text.mana?.text || /\bLand\b/.test(face.type_line || '')) {return autoFrameColors(target);}
		return face.colors || card.colors || [];
	}

	function makeCard(face, original, templates) {
		const card = structuredClone(isPlaneswalker(face) ? templates.planeswalker : templates.standard);
		Object.values(card.text).forEach(item => item.fontSize = 0);
		fillCardText(card, face, false);
		if (isPlaneswalker(face)) {fillPlaneswalker(card, face);}
		colorFrames(card, face, original);
		return card;
	}
	//Returns false if there are no automatic colors for the card's frame
	function colorFrames(card, face, original) {
		if (card.version == 'planeswalkerRegular') {
			card.frames = planeswalkerLayers(colorsOf(card, face, original), card.text.mana.text);
		} else if (canColor(card)) {
			card.frames = autoFrameLayers(card.framePack, card, colorsOf(card, face, original));
		} else {
			return false;
		}
		return true;
	}
	//Colors a card that was saved earlier, unless its frame images were changed since it was imported. Nothing else is touched
	async function recolor(name, deck, face, original, defaultFrames) {
		const {card, missing} = await CardStorage.folder.load(deck + '/' + name);
		const summary = frames => JSON.stringify(frames.map(frame => [frame.src, frame.masks.map(mask => mask.src)]));
		const isUntouched = !card.frames.length || summary(card.frames) == summary(defaultFrames);
		//saving a card without its missing images would make it forget about them
		if (missing.length || !isUntouched || !colorFrames(card, face, original)) {return false;}
		await CardStorage.folder.save(name, card, true, deck);
		return true;
	}

	//Cards that are saved with all of their text, but would usually have a special frame
	function needsSpecialFrame(card, face) {
		return ['split', 'adventure', 'flip', 'leveler', 'prepare'].includes(card.layout) || /\b(Saga|Class|Battle)\b/.test(face.type_line || '');
	}

	//Returns {saved, recolored, existing, basics, notFound, special}, which are all lists of names, and whether the default frame has automatic colors
	async function run(deck, list, progress, recolorExisting = false) {
		const names = parse(list);
		if (!names.length) {throw new Error('Please paste a decklist first, with one card on each line.');}
		if (!newCardTemplate) {throw new Error('Your default frame is still loading. Please try again in a moment.');}
		if (!await CardStorage.hasFolder()) {throw new Error('Decks are saved in folders, which needs the launcher. Please start Card Conjurer with launcher.exe or launcher.py.');}
		await CardStorage.folder.names(); //checks that the launcher is still running, and updates folder.decks
		if (!CardStorage.folder.decks) {throw new Error('This launcher is too old to save decks. Close every launcher window, start the latest one, then reload this page.');}

		const templates = {standard:structuredClone(newCardTemplate.card), planeswalker:planeswalkerTemplate(newCardTemplate)};
		if (!templates.standard.text.rules && !templates.standard.text.case) {
			throw new Error('Your default frame has no box for rules text. Please choose another default frame in Settings, then reload this page.');
		}
		await Promise.all(Object.values(templates).map(CardStorage.embedImages));

		const {cards, notFound} = await lookUp(names, progress);
		const report = {saved:[], recolored:[], existing:[], basics:[], notFound:notFound, special:[], colored:canColor(templates.standard)};
		const faces = [];
		//a list can name both sides of the same card
		cards.filter((card, index) => cards.findIndex(other => other.id == card.id) == index).forEach(card => {
			if (/^Basic\b/.test(card.type_line || '')) {
				report.basics.push(card.name);
			} else {
				facesOf(card).forEach(face => faces.push({card, face}));
			}
		});
		try {
			for (const {card, face} of faces) {
				progress(`Saving cards (${report.saved.length + report.recolored.length + report.existing.length} of ${faces.length})...`);
				const result = await CardStorage.folder.save(face.name, makeCard(face, card, templates), false, deck);
				if (result.conflict) {
					const recolored = recolorExisting && await recolor(result.conflict, result.deck || deck, face, card, templates.standard.frames);
					(recolored ? report.recolored : report.existing).push(face.name);
				} else {
					report.saved.push(face.name);
					if (needsSpecialFrame(card, face)) {report.special.push(face.name);}
				}
			}
		} catch (error) {
			throw new Error(`${error.message} ${report.saved.length} of ${faces.length} cards were saved. Import the same list again to add the rest.`);
		}
		return report;
	}
	return {parse, run};
})();

async function importDeck() {
	const status = document.querySelector('#deck-import-status');
	const button = document.querySelector('#deck-import-button');
	const nameInput = document.querySelector('#deck-import-name');
	const deck = nameInput.value.trim();
	if (!deck) {
		status.textContent = 'Please enter a name for the deck.';
		nameInput.focus();
		return;
	}
	button.disabled = true;
	try {
		const report = await DeckImport.run(deck, document.querySelector('#deck-import-list').value, message => status.textContent = message, document.querySelector('#deck-import-recolor').checked);
		const count = list => list.length + (list.length == 1 ? ' card' : ' cards');
		const lines = [`Saved ${count(report.saved)} in "${deck}". You can open them from "Load a saved card" below.`];
		if (report.notFound.length) {lines.push(`Not found, so please check the spelling: ${report.notFound.join('; ')}`);}
		if (report.recolored.length) {lines.push(`Colored the frames of ${count(report.recolored)} that you already had. If one of them is open, load it again before saving it.`);}
		if (report.existing.length) {lines.push(`Already in this deck, so left unchanged: ${report.existing.join('; ')}`);}
		if (!report.colored) {lines.push('Your default frame doesn\'t support automatic colors, so these cards use it as it is. The frames listed under "Automatically update frame" do.');}
		if (report.special.length) {lines.push(`Saved on a standard frame, but usually have a special one: ${report.special.join('; ')}`);}
		if (report.basics.length) {lines.push(`Basic lands skipped: ${report.basics.join('; ')}`);}
		status.replaceChildren(...lines.map(line => {
			const element = document.createElement('div');
			element.textContent = line;
			return element;
		}));
	} catch (error) {
		console.error(error);
		status.textContent = 'The import stopped. ' + error.message;
	}
	button.disabled = false;
	await loadAvailableCards();
}
