//DECK IMPORT
//Turns a decklist into saved cards that have their text filled in, for the Import/Save tab.
//The cards are made without opening them, so the card being edited isn't affected. Each one is a copy of the new card that
//the page started with (newCardTemplate in creator-23.js), so it uses the default frame. See currentTemplate()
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
		placeSymbol(card, template.setSymbol);
		return card;
	}

	//SET SYMBOLS
	//The same fit as resetSetSymbol. A symbol is {src, width, height, custom}, where custom has the x, y and zoom from the Settings page
	function placeSymbol(card, {src, width, height, custom}) {
		const bounds = card.setSymbolBounds;
		if (src) {card.setSymbolSource = src;}
		if (!bounds || !width || !height) {return;}
		const zoom = custom?.zoom ? custom.zoom / 100 : Math.min(bounds.width * card.width / width, bounds.height * card.height / height);
		const before = {center:0.5, right:1, bottom:1}; //how much of the symbol comes before the coordinates
		card.setSymbolZoom = zoom;
		card.setSymbolX = custom?.x != null ? custom.x / card.width : bounds.x - (before[bounds.horizontal] || 0) * width * zoom / card.width;
		card.setSymbolY = custom?.y != null ? custom.y / card.height : bounds.y - (before[bounds.vertical] || 0) * height * zoom / card.height;
	}
	//Resolves to null if the image can't be loaded
	function loadSymbol(src, custom = null) {
		return new Promise(resolve => {
			const image = new Image();
			image.crossOrigin = 'anonymous';
			image.onload = async () => {
				const holder = {setSymbolSource:src};
				await CardStorage.embedImages(holder);
				resolve({src:holder.setSymbolSource, width:image.width, height:image.height, custom:custom});
			};
			image.onerror = () => resolve(null);
			image.src = src;
		});
	}
	//The symbol of a set, or null
	async function setSymbolOf(code, rarity, custom = null) {
		const source = document.querySelector('#set-symbol-source').value;
		return await loadSymbol(setSymbolURL(code, rarity, source), custom) || await loadSymbol(setSymbolFallbackURL(code, rarity), custom);
	}
	//Remembers results, because many cards share a symbol
	function remember(find) {
		const found = new Map();
		return (...parameters) => {
			const key = parameters.join(' ');
			if (!found.has(key)) {found.set(key, find(...parameters));}
			return found.get(key);
		};
	}
	//Chooses symbols like the Card Creator does: a locked one first, then the user's default for the rarity. Never the one from the card's set.
	//Returns a function that finds the symbol for a rarity. It gives undefined to keep the new card's symbol, or null if there is none
	function symbolFinder() {
		const lockedURL = document.querySelector('#lockSetSymbolURL').checked;
		const lockedCode = document.querySelector('#lockSetSymbolCode').checked && document.querySelector('#set-symbol-code').value;
		return remember(async rarity => {
			if (lockedURL) {return undefined;}
			if (lockedCode) {return setSymbolOf(lockedCode, rarity);}
			const custom = defaultSetSymbol(rarity);
			if (!custom) {return null;}
			return custom.code ? setSymbolOf(custom.code, rarity, custom) : loadSymbol(custom.src, custom);
		});
	}
	//Whether a saved card has no symbol, or the one from the set that Scryfall found (which imports used to add)
	async function needsSymbol(card, face, sourceSymbolOf) {
		const source = card.setSymbolSource;
		if (!source || source.endsWith('/img/blank.png')) {return true;}
		const rarity = rarityOf(face);
		if (source == setSymbolURL(face.set, rarity)) {return true;}
		return source.startsWith('data:image/svg') && source == (await sourceSymbolOf(face.set, rarity))?.src;
	}

	//DEFAULT FRAME
	//The new card for the default frame in Settings. It may have been changed while another card was open, and frames can only be set up by
	//the Card Creator itself. So in that case, a second one opens out of sight
	var otherTemplate = null;
	async function currentTemplate() {
		const setting = defaultFrameSetting();
		const waitFor = async find => {
			for (var i = 0; i < 100; i ++) {
				const found = find();
				if (found) {return found;}
				await new Promise(resolve => setTimeout(resolve, 200));
			}
			throw new Error('Your default frame could not be loaded. Please reload this page, then try again.');
		};
		if (loadedDefaultFrame == setting) {return waitFor(() => newCardTemplate);}
		if (otherTemplate?.setting == setting) {return otherTemplate;}
		const page = document.createElement('iframe');
		page.style = 'position: fixed; left: -2000px; width: 1000px; height: 1000px; visibility: hidden;';
		page.src = '/';
		document.body.appendChild(page);
		try {
			otherTemplate = structuredClone(await waitFor(() => page.contentWindow.newCardTemplate));
		} finally {
			page.remove();
		}
		return otherTemplate;
	}

	//COLORS
	const colorNames = {W:'White', U:'Blue', B:'Black', R:'Red', G:'Green', M:'Multicolored', A:'Artifact', L:'Land', C:'Colorless', V:'Vehicle'};
	const colorName = new RegExp('^(' + Object.values(colorNames).join('|') + ')\\b(.*)$');
	//The images of a pack that come in different colors, as {kind: {color: frame}}. 'Blue Frame' is a 'Frame' in 'Blue'
	async function variantsOf(pack) {
		const variants = {};
		const {frames} = await FrameCatalog.pack(pack).catch(() => ({frames:[]}));
		frames.forEach(frame => {
			const [, color, kind] = (frame.name || '').match(colorName) || [];
			if (color) {((variants[kind.trim()] ||= {})[color]) ||= frame;}
		});
		Object.keys(variants).forEach(kind => {
			if (!['White', 'Blue', 'Black', 'Red', 'Green'].every(color => variants[kind][color])) {delete variants[kind];}
		});
		return variants;
	}
	//For packs without automatic colors of their own (see autoFrameStyles): replaces images with the same ones in other colors
	function variantLayers(variants, layers, target, colors) {
		const {pinline, pt} = cardFrameProperties(colors, target.text.mana?.text || '', target.text.type.text, target.text.pt?.text || '');
		const main = colors.length > 1 && !pinline.endsWith('L') ? 'M' : pinline.length > 1 ? 'L' : pinline;
		const alternatives = {A:'AC', C:'CA', L:'LCA', V:'VA', M:'M'};
		const isPT = kind => /Power|Toughness|\bPT\b/.test(kind);
		const recolor = (kind, letter, layer) => {
			const color = [...(alternatives[letter] || letter)].map(option => colorNames[option]).find(name => variants[kind][name]);
			if (!color) {return layer;}
			const {name, src, bounds} = variants[kind][color];
			return {...layer, name:name, src:src, ...(bounds && !layer?.bounds ? {bounds:{...bounds}} : {}), masks:layer?.masks || []};
		};
		const kindOf = layer => {
			const kind = (layer.name || '').match(colorName)?.[2].trim();
			//not if it's the user's own image, or from another pack
			return kind !== undefined && variants[kind] && Object.values(variants[kind]).some(frame => frame.src == layer.src) ? kind : null;
		};
		const result = layers.length ? layers : variants.Frame ? [recolor('Frame', main)] : [];
		const colored = result.map(layer => {
			const kind = kindOf(layer);
			return kind == null ? layer : isPT(kind) ? (pt ? recolor(kind, pt, layer) : null) : recolor(kind, main, layer);
		}).filter(Boolean);
		const ptKind = Object.keys(variants).find(isPT);
		if (pt && ptKind && colored.length && !colored.some(layer => isPT(layer.name || ''))) {
			colored.unshift(recolor(ptKind, pt));
		}
		return colored.filter(Boolean);
	}
	async function canColor(card) {
		if (!card.text.type) {return false;}
		if (card.version == 'planeswalkerRegular') {return true;}
		return Boolean(autoFrameStyles[card.framePack] && card.text.mana) || Object.keys(await variantsOf(card.framePack)).length > 0;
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

	async function makeCard(face, original, templates, symbol) {
		const card = structuredClone(isPlaneswalker(face) ? templates.planeswalker : templates.standard);
		Object.values(card.text).forEach(item => item.fontSize = 0);
		fillCardText(card, face, false);
		if (isPlaneswalker(face)) {fillPlaneswalker(card, face);}
		card.frames = await colorLayers(card, face, original) || card.frames;
		card.infoRarity = rarityOf(face).toUpperCase();
		//the new card's symbol may belong to another rarity
		if (symbol !== undefined) {placeSymbol(card, symbol || {src:'/img/blank.png', width:1, height:1});}
		return card;
	}
	//The frame images for a card in its own colors, topmost first. Returns null if its frame only has one color
	async function colorLayers(card, face, original) {
		if (!await canColor(card)) {return null;}
		const target = structuredClone({...card, frames:framesWithoutImages(card.frames)}); //some frames also color the text
		const colors = colorsOf(target, face, original);
		if (card.version == 'planeswalkerRegular') {
			return planeswalkerLayers(colors, target.text.mana.text);
		}
		if (autoFrameStyles[card.framePack] && target.text.mana) {
			const layers = autoFrameLayers(card.framePack, target, colors);
			if (target.text.pt) {card.text.pt.text = target.text.pt.text;}
			return layers;
		}
		return variantLayers(await variantsOf(card.framePack), target.frames, target, colors);
	}
	//Moves what the user may have added to a card over to another frame
	async function transfer(from, to, replaceSymbol) {
		Object.keys(to.text).forEach(key => {
			if (from.text[key]) {to.text[key].text = from.text[key].text;}
		});
		const copy = keys => keys.forEach(key => {if (from[key] !== undefined) {to[key] = from[key];}});
		copy(Object.keys(from).filter(key => /^(info|serial)/.test(key)));
		if (from.watermarkSource && !from.watermarkSource.endsWith('/img/blank.png')) {copy(Object.keys(from).filter(key => /^watermark(?!Bounds)/.test(key)));}
		if (!replaceSymbol && from.setSymbolSource != to.setSymbolSource) {copy(['setSymbolSource', 'setSymbolX', 'setSymbolY', 'setSymbolZoom']);}
		if (from.artSource && !from.artSource.endsWith('/img/blank.png')) {
			copy(['artSource', 'artX', 'artY', 'artZoom', 'artRotate']);
			//the same fit as autoFitArt, because the art of the other frame has a different shape
			const {width, height} = await loadSymbol(from.artSource) || {};
			const bounds = to.artBounds;
			if (width && bounds) {
				const zoom = Math.max(bounds.width * to.width / width, bounds.height * to.height / height);
				to.artZoom = zoom;
				to.artX = bounds.x - (width * zoom / to.width - bounds.width) / 2;
				to.artY = bounds.y - (height * zoom / to.height - bounds.height) / 2;
				to.artRotate = 0;
			}
		}
	}
	//Gives a card that was saved earlier the default frame in the right colors, unless its frame images were changed since it was imported.
	//Also gives it the user's set symbol, unless it already has one that they chose. Art and text are kept
	async function update(name, deck, face, original, templates, symbol, sourceSymbolOf) {
		const {card, missing} = await CardStorage.folder.load(deck + '/' + name);
		//saving a card without its missing images would make it forget about them
		if (missing.length) {return false;}
		const before = JSON.stringify(card);
		const getsSymbol = Boolean(symbol) && await needsSymbol(card, face, sourceSymbolOf);
		if (getsSymbol) {card.infoRarity = rarityOf(face).toUpperCase();}
		const colored = await colorLayers(card, face, original);
		const summary = frameSummary(card.frames);
		const isUntouched = [[], templates.standard.frames, colored || []].some(frames => summary == frameSummary(frames));
		var result = card;
		if (isUntouched) {
			const fresh = await makeCard(face, original, templates, symbol);
			if (fresh.framePack != card.framePack || (fresh.marginPack || null) != (card.marginPack || null)) {
				await transfer(card, fresh, getsSymbol);
				result = fresh;
			} else if (colored) {
				card.frames = colored;
			}
		}
		if (result == card && getsSymbol) {placeSymbol(card, symbol);}
		if (JSON.stringify(result) == before) {return false;}
		await CardStorage.folder.save(name, result, true, deck);
		return true;
	}

	//Cards that are saved with all of their text, but would usually have a special frame
	function needsSpecialFrame(card, face) {
		return ['split', 'adventure', 'flip', 'leveler', 'prepare'].includes(card.layout) || /\b(Saga|Class|Battle)\b/.test(face.type_line || '');
	}

	//Returns {saved, updated, existing, basics, notFound, special}, which are all lists of names, noSymbol (a list of rarities), and whether the default frame has automatic colors
	async function run(deck, list, progress, updateExisting = false) {
		const names = parse(list);
		if (!names.length) {throw new Error('Please paste a decklist first, with one card on each line.');}
		if (!await CardStorage.hasFolder()) {throw new Error('Decks are saved in folders, which needs the launcher. Please start Card Conjurer with launcher.exe or launcher.py.');}
		await CardStorage.folder.names(); //checks that the launcher is still running, and updates folder.decks
		if (!CardStorage.folder.decks) {throw new Error('This launcher is too old to save decks. Close every launcher window, start the latest one, then reload this page.');}

		progress('Loading your default frame...');
		const template = await currentTemplate();
		const templates = {standard:structuredClone(template.card), planeswalker:planeswalkerTemplate(template)};
		if (!templates.standard.text.rules && !templates.standard.text.case) {
			throw new Error('Your default frame has no box for rules text. Please choose another default frame in Settings.');
		}
		await Promise.all(Object.values(templates).map(CardStorage.embedImages));

		const {cards, notFound} = await lookUp(names, progress);
		const symbolOf = symbolFinder();
		const sourceSymbolOf = remember(setSymbolOf);
		const report = {saved:[], updated:[], existing:[], noSymbol:[], basics:[], notFound:notFound, special:[], colored:await canColor(templates.standard)};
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
				progress(`Saving cards (${report.saved.length + report.updated.length + report.existing.length} of ${faces.length})...`);
				const rarity = rarityOf(face);
				const symbol = await symbolOf(rarity);
				if (symbol === null && !report.noSymbol.includes(rarity)) {report.noSymbol.push(rarity);}
				const result = await CardStorage.folder.save(face.name, await makeCard(face, card, templates, symbol), false, deck);
				if (result.conflict) {
					const updated = updateExisting && await update(result.conflict, result.deck || deck, face, card, templates, symbol, sourceSymbolOf);
					(updated ? report.updated : report.existing).push(face.name);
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
	return {parse, run, colorLayers};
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
		const report = await DeckImport.run(deck, document.querySelector('#deck-import-list').value, message => status.textContent = message, document.querySelector('#deck-import-update').checked);
		const count = list => list.length + (list.length == 1 ? ' card' : ' cards');
		const lines = [`Saved ${count(report.saved)} in "${deck}". You can open them from "My Cards" above.`];
		if (report.notFound.length) {lines.push(`Not found, so please check the spelling: ${report.notFound.join('; ')}`);}
		if (report.noSymbol.length) {lines.push(`You have no working default set symbol for these rarities: ${report.noSymbol.map(rarityName).join(', ')}. Choose them in Settings, then import this list again with "Also update existing cards" checked.`);}
		if (report.updated.length) {lines.push(`Updated ${count(report.updated)} that you already had. If one of them is open, load it again before saving it.`);}
		if (report.existing.length) {lines.push(`Already in this deck, so left unchanged: ${report.existing.join('; ')}`);}
		if (!report.colored) {lines.push('Your default frame doesn\'t come in different colors, so these cards use it as it is.');}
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
