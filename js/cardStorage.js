//SAVED CARDS
//Two places that can hold saved cards, with the same functions:
//	folder:		real files on this computer. Needs the launcher (launcher.py or launcher.exe), which reads and writes them (see card_store.py). No size limit
//	browser:	this browser's localStorage, limited to 5MB. Used when the site runs without the launcher, and for older saves
//
//	names()						the names of the saved cards
//	load(name)					{card, missing}, where missing lists the image files that couldn't be found
//	save(name, card, overwrite)	{name}, or {conflict, suggestion} if there already is a card with that name
//	remove(name)
//
//In the folder, cards can be grouped into decks. The name of a card in a deck is "deck/card", except when saving:
//that takes (and returns) the card's own name, with the deck as an extra argument. See splitName()
window.CardStorage = window.CardStorage || (function() {
	async function request(method, path, body) {
		var response;
		try {
			response = await fetch('/api/' + path, {method:method, body:body});
		} catch (error) {
			throw new Error('Card Conjurer\'s launcher isn\'t responding. Please check that it\'s still running, then try again.');
		}
		//other web servers may answer with a page of their own
		const result = await response.json().catch(() => null);
		if (!result || (!response.ok && response.status != 409)) {
			throw new Error(result?.error || 'The launcher sent an unexpected response (' + response.status + ').');
		}
		return result;
	}
	const folder = {
		path: null,
		decks: null, //the names of all decks. Stays null if the launcher is too old to support them
		async names() {
			const result = await request('GET', 'cards');
			if (!Array.isArray(result.cards)) {throw new Error('This server can\'t save cards.');}
			this.path = result.folder;
			this.decks = result.decks || null;
			return result.cards;
		},
		load(name) {
			return request('GET', 'cards/' + encodeURIComponent(name));
		},
		async save(name, card, overwrite = false, deck = null) {
			//an older launcher would ignore the deck, and mix its cards with the others
			if (deck && !this.decks) {throw new Error('This launcher is too old to save cards in decks. Close every launcher window, then start the latest one.');}
			const options = new URLSearchParams();
			if (overwrite) {options.set('overwrite', 1);}
			if (deck) {options.set('deck', deck);}
			const result = await request('PUT', 'cards/' + encodeURIComponent(name) + '?' + options, JSON.stringify(card));
			return result.suggestion ? {conflict:result.name, suggestion:result.suggestion, deck:result.deck} : result;
		},
		remove(name) {
			return request('DELETE', 'cards/' + encodeURIComponent(name));
		},
		open() {
			return request('POST', 'open-folder');
		},
		splitName(name) {
			const slash = name.indexOf('/');
			return slash < 0 ? {deck:null, name:name} : {deck:name.slice(0, slash), name:name.slice(slash + 1)};
		}
	};

	const browser = {
		async names() {
			return JSON.parse(localStorage.getItem('cardKeys')) || [];
		},
		async load(name) {
			const card = JSON.parse(localStorage.getItem(name));
			if (!card) {throw new Error('The card could not be found.');}
			return {card:card, missing:[]};
		},
		async save(name, card, overwrite = false) {
			name = name.trim();
			const names = await this.names();
			if (names.includes(name) && !overwrite) {
				var number = 1;
				while (names.includes(name + ' (' + number + ')')) {number ++;}
				return {conflict:name, suggestion:name + ' (' + number + ')'};
			}
			try {
				localStorage.setItem(name, JSON.stringify(card));
				if (!names.includes(name)) {
					localStorage.setItem('cardKeys', JSON.stringify([...names, name].sort()));
				}
			} catch (error) {
				if (!names.includes(name)) {localStorage.removeItem(name);}
				throw new Error('You have exceeded your browser\'s 5MB of local storage. Start Card Conjurer with launcher.exe or launcher.py to save cards to a folder instead, which has no limit. If you already did, an older launcher is still running: close every launcher window, start it once, then save again. Your card will stay on this page.');
			}
			return {name:name};
		},
		splitName(name) {
			return {deck:null, name:name};
		},
		async remove(name) {
			localStorage.setItem('cardKeys', JSON.stringify((await this.names()).filter(other => other != name)));
			localStorage.removeItem(name);
		}
	};

	//Once the folder has been found it stays in use, so that a stopped launcher causes an error message
	//instead of cards quietly being saved somewhere else
	var folderFound = false;
	async function hasFolder() {
		if (!folderFound) {
			folderFound = await folder.names().then(() => true, () => false);
		}
		return folderFound;
	}

	//Replaces links to images with the images themselves, so that a saved card doesn't depend on anything else.
	//Images that are part of Card Conjurer stay links. Returns the links that couldn't be downloaded.
	async function embedImages(card) {
		const images = [[card, 'artSource'], [card, 'setSymbolSource'], [card, 'watermarkSource']];
		(card.frames || []).forEach(frame => {
			images.push([frame, 'src']);
			(frame.masks || []).forEach(mask => images.push([mask, 'src']));
		});
		const failed = [];
		await Promise.all(images.map(async ([owner, key]) => {
			const source = owner[key];
			if (!source || source.startsWith('data:')) {return;}
			const url = new URL(source, window.location.origin);
			if (url.origin == window.location.origin && url.pathname.startsWith('/img/')) {
				owner[key] = url.pathname; //without the address, so that it still works if the site moves
				return;
			}
			try {
				const response = await fetch(url);
				const blob = await response.blob();
				if (!response.ok || /^(text|application\/json)/.test(blob.type)) {throw new Error('Not an image');}
				owner[key] = await readAsDataURL(blob);
			} catch (error) {
				console.warn('Could not store a copy of ' + url, error);
				failed.push(url.href);
			}
		}));
		return failed;
	}
	function readAsDataURL(blob) {
		return new Promise((resolve, reject) => {
			const reader = new FileReader();
			reader.onload = () => resolve(reader.result);
			reader.onerror = () => reject(reader.error);
			reader.readAsDataURL(blob);
		});
	}
	return {folder, browser, hasFolder, embedImages};
})();
