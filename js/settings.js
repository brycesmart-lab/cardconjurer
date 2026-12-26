//SITE SETTINGS
//Loaded in the <head> of the main page, so saved sizes are applied before anything is drawn.
//
//To add a setting, add a line to "definitions" below, then add a control for it in settingsPage.js.
//	default:	returned by Settings.get() until the user saves something else
//	css:		(optional) CSS variable that is kept in sync with the value. A null value leaves the stylesheet's own value in charge
//	min/max:	(optional) saved numbers outside of this range are ignored
//Only values that differ from the defaults are stored, so defaults can be changed later without a migration.
window.Settings = window.Settings || (function() {
	const storageKey = 'cardConjurerSettings';
	const definitions = {
		'ui.scale': {default:null, css:'--ui-scale', min:0.4, max:2},
		'ui.textScale': {default:null, css:'--text-scale', min:0.7, max:1.6},
		'ui.previewScale': {default:null, css:'--preview-scale', min:0.4, max:1.5},
		'ui.pickerScale': {default:null, css:'--picker-scale', min:0.5, max:2.5},
		//layers are the frame images placed on a new card, topmost first (in the same format as card.frames)
		//marginPack is an optional pack of print margins to add on top
		'defaults.frame': {default:{group:'Standard-3', pack:'M15Regular-1', marginPack:null, layers:[]}},
		//{rarity key: {code or src, x, y, zoom}}. A missing x, y or zoom is fitted to the frame. See setSymbols.js
		'defaults.setSymbols': {default:{}},
		//the choices on the Print & Publish page. bleed is in inches, size and radius are in pixels. See prepPage.js
		'prep.options': {default:{print:true, bleed:0.125, thumbs:true, size:800, radius:64}}
	};

	function read() {
		try {
			const saved = JSON.parse(localStorage.getItem(storageKey));
			return saved && typeof saved.values == 'object' && saved.values ? saved.values : {};
		} catch (error) {
			console.warn('Saved settings could not be read, so the defaults are being used.', error);
			return {};
		}
	}
	function write(values) {
		try {
			localStorage.setItem(storageKey, JSON.stringify({version:1, values:values}));
			return true;
		} catch (error) {
			notify('That setting could not be saved because your browser\'s local storage is full. Uploaded images are the usual cause: try an image URL or the local_art folder instead, or delete some saved cards.', 10);
			return false;
		}
	}
	function isValid(definition, value) {
		if (value === undefined || value === null) {return false;}
		if (definition.css) {return Number.isFinite(value) && value >= definition.min && value <= definition.max;}
		return typeof value == typeof definition.default;
	}
	function definitionOf(key) {
		if (!definitions[key]) {throw new Error('Unknown setting: ' + key);}
		return definitions[key];
	}
	function get(key) {
		const definition = definitionOf(key);
		const saved = read()[key];
		return isValid(definition, saved) ? saved : JSON.parse(JSON.stringify(definition.default));
	}
	//returns false if the value could not be stored
	function set(key, value) {
		definitionOf(key);
		const values = read();
		values[key] = value;
		const saved = write(values);
		applyCSS(key);
		return saved;
	}
	function reset(key) {
		definitionOf(key);
		const values = read();
		delete values[key];
		write(values);
		applyCSS(key);
	}
	function applyCSS(key) {
		const variable = definitions[key].css;
		if (!variable) {return;}
		const value = get(key);
		if (value === null) {
			document.documentElement.style.removeProperty(variable);
		} else {
			document.documentElement.style.setProperty(variable, value);
		}
	}

	Object.keys(definitions).forEach(applyCSS);
	return {get, set, reset, definitions};
})();
