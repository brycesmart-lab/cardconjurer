//SET SYMBOL HELPERS
//Shared by the Card Creator and the Settings page
var setSymbolRarities = [
	{key:'c', name:'Common'},
	{key:'u', name:'Uncommon'},
	{key:'r', name:'Rare'},
	{key:'m', name:'Mythic'},
	{key:'s', name:'Special'}
];
var setSymbolAliases = new Map([
	["anb", "ana"],
	["tsb", "tsp"],
	["pmei", "sld"],
]);
var corsProxy = 'https://corsproxy.io/?';

//'M', 'mythic' and 'Mythic Rare' all become 'm'. Anything that isn't a rarity becomes null
function parseRarity(input) {
	const text = (input || '').trim().toLowerCase();
	const rarity = setSymbolRarities.find(item => text == item.key || text == item.name.toLowerCase());
	if (rarity) {return rarity.key;}
	return text == 'mythic rare' ? 'm' : null;
}
//The rarity of a card from Scryfall. The few that are neither common, uncommon, rare nor mythic count as special
function rarityOf(scryfallCard) {
	return parseRarity(scryfallCard.rarity) || 's';
}
function rarityName(key) {
	return setSymbolRarities.find(item => item.key == key).name;
}
function setSymbolURL(setCode, rarity, source = 'cardconjurer') {
	setCode = setCode.trim().toLowerCase();
	rarity = parseRarity(rarity) || (rarity || '').trim().toLowerCase() || 'c';
	if (['sld', 'a22', 'a23', 'j22'].includes(setCode)) {
		return `/img/setSymbols/custom/${setCode}-${rarity}.png`;
	} else if (['cc', 'logan', 'joe'].includes(setCode)) {
		return `/img/setSymbols/custom/${setCode}-${rarity}.svg`;
	}
	var extension = 'svg';
	if (['moc', 'ltr', 'ltc', 'cmm', 'who', 'scd', 'woe', 'wot', 'woc', 'lci', 'lcc', 'mkm', 'mkc', 'otj', 'otc'].includes(setCode)) {
		extension = 'png';
	}
	setCode = setSymbolAliases.get(setCode) || setCode;
	if (source == 'gatherer') {
		return 'http://gatherer.wizards.com/Handlers/Image.ashx?type=symbol&set=' + setCode + '&size=large&rarity=' + rarity;
	} else if (source == 'hexproof') {
		return 'https://api.hexproof.io/symbols/set/' + setCode + '/' + rarity;
	}
	return `/img/setSymbols/official/${setCode}-${rarity}.${extension}`;
}
//Used when setSymbolURL() leads nowhere, such as for sets that are newer than the images in this repo
function setSymbolFallbackURL(setCode, rarity) {
	setCode = setCode.trim().toLowerCase();
	rarity = parseRarity(rarity) || (rarity || '').trim().toLowerCase() || 'c';
	//it doesn't have the other ones
	if (!['c', 'u', 'r', 'm', 'b'].includes(rarity)) {rarity = 'r';}
	return 'https://api.hexproof.io/symbols/set/' + encodeURIComponent(setSymbolAliases.get(setCode) || setCode) + '/' + rarity;
}
//Turns whatever was typed into a URL field into something that can be loaded onto a canvas
function resolveImageURL(url) {
	if (url.startsWith('data:') || url.startsWith('/') || url.startsWith(corsProxy)) {
		return url;
	} else if (!url.includes('http')) {
		// If an image URL does not have HTTP in it, assume it's a local file in the repo local_art directory.
		return '/local_art/' + url;
	} else if (new URLSearchParams(window.location.search).get('noproxy') != '') {
		//CORS PROXY LINKS
		//Previously: https://cors.bridged.cc/
		return corsProxy + encodeURIComponent(url);
	}
	return url;
}
//The reverse: removes the proxy and this site's own address, so that a saved URL keeps working if either one changes
function portableImageURL(url) {
	if (url.startsWith(corsProxy)) {
		return decodeURIComponent(url.slice(corsProxy.length));
	} else if (url.startsWith(window.location.origin + '/')) {
		return url.slice(window.location.origin.length);
	}
	return url;
}
//The user's default symbol for a rarity as {src, x, y, zoom}, or null if they haven't chosen one
function defaultSetSymbol(rarity) {
	const saved = Settings.get('defaults.setSymbols')[rarity];
	if (!saved || !(saved.src || saved.code)) {return null;}
	return {...saved, src:saved.src ? resolveImageURL(saved.src) : setSymbolURL(saved.code, rarity)};
}
