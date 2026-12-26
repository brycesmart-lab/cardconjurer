"""
Saved cards, stored as ordinary files.

Every card is a folder that holds card.json and the images the card uses:

    Saved Cards/
        Lightning Bolt/
            card.json
            art.jpg
            set-symbol.svg

Cards can also be grouped into decks, which are folders of cards. The same card can be in several decks:

    Saved Cards/
        Goblins/
            Lightning Bolt/
                card.json

A card in a deck is identified as "Goblins/Lightning Bolt". Names never contain a slash themselves (see safe_name).

The folder's name is the card's name, so cards can be renamed, copied, and backed up with a file manager.
The Card Creator sends and receives cards with their images embedded as data URLs. This module turns those
into files and back again.
"""
import base64
import binascii
import json
import os
import re
import threading
import urllib.parse

CARD_FILE = "card.json"
FORMAT = 1
IMAGE_TYPES = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".gif": "image/gif",
    ".svg": "image/svg+xml",
    ".avif": "image/avif",
    ".bmp": "image/bmp",
}
EXTENSIONS = {mime: extension for extension, mime in reversed(IMAGE_TYPES.items())}
FILE_NAMES = {"artSource": "art", "setSymbolSource": "set-symbol", "watermarkSource": "watermark"}
MISSING_IMAGE = "/img/blank.png"


class CardError(Exception):
    """A problem that should be explained to the user."""


class CardExists(Exception):
    def __init__(self, name, suggestion, deck=None):
        super().__init__(name)
        self.name = name
        self.deck = deck
        self.suggestion = suggestion


def default_folder():
    return os.environ.get("CARD_CONJURER_SAVES") or os.path.join(
        os.path.expanduser("~"), "Card Conjurer", "Saved Cards"
    )


def safe_name(name):
    """Turns a card name into a valid folder name on every operating system."""
    name = re.sub(r"[\s\x00-\x1f]+", " ", name)
    name = re.sub(r"\s*:\s+", " - ", name)
    name = re.sub(r"[/\\:]+", "-", name)
    name = re.sub(r'[<>"|?*]', "", name)
    name = name[:100].strip(" .")
    if re.match(r"(con|prn|aux|nul|com\d|lpt\d)(\.|$)", name, re.IGNORECASE):
        name = "_" + name
    return name or "unnamed"


def images_in(value, path=()):
    """Yields (path, data URL) for each embedded image. Only looks at image fields, never at card text."""
    if isinstance(value, dict):
        items = value.items()
    elif isinstance(value, list):
        items = enumerate(value)
    else:
        return
    for key, item in items:
        if isinstance(item, str):
            if (key == "src" or str(key).endswith("Source")) and item.startswith("data:"):
                yield path + (key,), item
        else:
            yield from images_in(item, path + (key,))


def parent_of(card, path):
    for key in path[:-1]:
        card = card[key]
    return card


def decode(data_url):
    """Returns (extension, bytes), or None if it isn't a valid data URL."""
    header, comma, body = data_url.partition(",")
    if not comma:
        return None
    mime, *options = header[len("data:"):].split(";")
    try:
        if "base64" in options:
            content = base64.b64decode(body)
        else:
            content = urllib.parse.unquote_to_bytes(body)
    except (binascii.Error, ValueError):
        return None
    return EXTENSIONS.get(mime.lower(), ".bin"), content


def encode(file_name, content):
    mime = IMAGE_TYPES.get(os.path.splitext(file_name)[1].lower(), "application/octet-stream")
    return "data:%s;base64,%s" % (mime, base64.b64encode(content).decode("ascii"))


class CardStore:
    def __init__(self, folder=None):
        self.folder = os.path.abspath(folder or default_folder())
        self.lock = threading.RLock()

    @staticmethod
    def _cards_in(folder):
        try:
            with os.scandir(folder) as entries:
                found = [entry.name for entry in entries if os.path.isfile(os.path.join(entry.path, CARD_FILE))]
        except (FileNotFoundError, NotADirectoryError):
            return []
        return sorted(found, key=str.casefold)

    def decks(self):
        """Returns {deck: names of its cards}. A folder is a deck if it holds cards, and isn't a card itself."""
        try:
            with os.scandir(self.folder) as entries:
                folders = [entry for entry in entries if entry.is_dir()]
        except FileNotFoundError:
            return {}
        found = {}
        for entry in sorted(folders, key=lambda entry: entry.name.casefold()):
            if not os.path.isfile(os.path.join(entry.path, CARD_FILE)):
                cards = self._cards_in(entry.path)
                if cards:
                    found[entry.name] = cards
        return found

    def names(self):
        """Every card. The ones in decks come last, as "deck/card"."""
        return self._cards_in(self.folder) + [
            "%s/%s" % (deck, card) for deck, cards in self.decks().items() for card in cards
        ]

    def make_folder(self):
        os.makedirs(self.folder, exist_ok=True)
        return self.folder

    def _path(self, name):
        # Comparing with the real folders means that a name can never point outside of the store
        if name not in self.names():
            raise CardError('There is no saved card named "%s".' % name)
        return os.path.join(self.folder, *name.split("/"))

    def _read(self, path):
        with open(os.path.join(path, CARD_FILE), encoding="utf-8") as file:
            document = json.load(file)
        if not isinstance(document, dict) or not isinstance(document.get("card"), dict):
            raise ValueError("not a saved card")
        if document.get("format", 0) > FORMAT:
            raise CardError("This card was saved by a newer version of Card Conjurer.")
        return document

    def _files_of(self, path):
        """The image files that belong to the card. Anything else in its folder belongs to the user."""
        try:
            files = {image["file"] for image in self._read(path)["images"]}
        except (OSError, ValueError, KeyError, TypeError, CardError):
            return set()
        return {file for file in files if self._is_plain(file)}

    @staticmethod
    def _is_plain(file):
        return isinstance(file, str) and file not in ("", ".", "..", CARD_FILE) and not re.search(r"[/\\:]", file)

    def load(self, name):
        """Returns (card, names of image files that could not be found)."""
        with self.lock:
            path = self._path(name)
            try:
                document = self._read(path)
                card = document["card"]
                missing = []
                for image in document.get("images", []):
                    file = image["file"]
                    try:
                        if not self._is_plain(file):
                            raise FileNotFoundError(file)
                        with open(os.path.join(path, file), "rb") as opened:
                            source = encode(file, opened.read())
                    except FileNotFoundError:
                        missing.append(str(file))
                        source = MISSING_IMAGE
                    parent_of(card, image["path"])[image["path"][-1]] = source
            except (ValueError, KeyError, IndexError, TypeError) as error:
                raise CardError('"%s" could not be read, because its %s is damaged.' % (name, CARD_FILE)) from error
            return card, sorted(set(missing))

    def _deck_folder(self, deck):
        """The folder for a deck, which may not exist yet."""
        deck = safe_name(deck)
        for card in self._cards_in(self.folder):
            if card.casefold() == deck.casefold():
                raise CardError('There is already a saved card named "%s", so a deck can\'t have that name.' % card)
        return os.path.join(self.folder, deck)

    def _real_deck(self, folder):
        """The deck's name as names() spells it, because typing it in another case also finds it on some systems."""
        deck = os.path.basename(folder)
        return next((other for other in self.decks() if other.casefold() == deck.casefold()), deck)

    def save(self, name, card, overwrite=False, deck=None):
        """Returns the name that the card was saved under (without its deck)."""
        if not isinstance(card, dict):
            raise CardError("That isn't a card.")
        name = safe_name(name)
        with self.lock:
            # Windows and macOS ignore case in folder names, so do the same everywhere
            folder = self._deck_folder(deck) if deck else self.folder
            existing = {other.casefold(): other for other in self._cards_in(folder)}
            if not deck:
                # A card in the same folder as a deck would hide the deck
                decks = {other.casefold() for other in self.decks()}
                base, number = name, 1
                while name.casefold() in decks:
                    name = "%s (%d)" % (base, number)
                    number += 1
            if name.casefold() in existing:
                name = existing[name.casefold()]
                if not overwrite:
                    number = 1
                    while ("%s (%d)" % (name, number)).casefold() in existing:
                        number += 1
                    raise CardExists(name, "%s (%d)" % (name, number), deck and self._real_deck(folder))
            path = os.path.join(folder, name)
            os.makedirs(path, exist_ok=True)
            self._write(path, card)
            return name

    def _write(self, path, card):
        previous = self._files_of(path)
        # Never replace files that the user put in the folder
        taken = {file.casefold() for file in os.listdir(path)} - {file.casefold() for file in previous}
        contents = {}  # file name: bytes
        file_for = {}  # data URL: file name, so that repeated images are only stored once
        images = []
        for image_path, data_url in list(images_in(card)):
            if data_url not in file_for:
                decoded = decode(data_url)
                if not decoded:
                    continue
                extension, content = decoded
                default = "mask" if "masks" in image_path else "frame" if "frames" in image_path else "image"
                base = FILE_NAMES.get(image_path[-1], default)
                file, number = base + extension, 2
                while file.casefold() in taken:
                    file = "%s-%d%s" % (base, number, extension)
                    number += 1
                taken.add(file.casefold())
                file_for[data_url] = file
                contents[file] = content
            images.append({"path": list(image_path), "file": file_for[data_url]})
        for image in images:
            parent_of(card, image["path"])[image["path"][-1]] = image["file"]
        document = {"format": FORMAT, "images": images, "card": card}
        contents[CARD_FILE] = json.dumps(document, ensure_ascii=False, indent="\t").encode("utf-8")

        # Everything is written under temporary names first, so running out of space can't damage an existing save
        temporary = {file: os.path.join(path, file + ".tmp") for file in contents}
        try:
            for file, content in contents.items():
                with open(temporary[file], "wb") as opened:
                    opened.write(content)
            for file in contents:  # card.json is last
                os.replace(temporary[file], os.path.join(path, file))
        except OSError:
            for file in temporary.values():
                if os.path.exists(file):
                    os.remove(file)
            if not os.listdir(path):
                os.rmdir(path)
            raise
        for file in previous - set(contents):
            try:
                os.remove(os.path.join(path, file))
            except OSError:
                pass  # an unused leftover isn't worth failing the save

    def delete(self, name):
        with self.lock:
            path = self._path(name)
            for file in self._files_of(path):
                try:
                    os.remove(os.path.join(path, file))
                except FileNotFoundError:
                    pass
            os.remove(os.path.join(path, CARD_FILE))
            # Also removes the deck's folder along with its last card
            while path != self.folder and not os.listdir(path):
                os.rmdir(path)
                path = os.path.dirname(path)
