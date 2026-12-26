# Card Conjurer
Card Conjurer was created by a passionate Magic the Gathering player and grew to become probably the most popular online card generator known to the game.
In November of 2022, Wizards of the Coast served the original creator and webhost of the site with Ceas and Desist paperwork, forcing the site offline.
This repository is for the purpose of making the application usable on your local machine and maintaining templates in perpetuity.
## Setup
- Clone this repo somewhere on your system. (Or download the Zip with CODE > Download Zip above)
- On Windows, run `launcher.exe`. On macOS and Linux, run `python3 launcher.py` in this folder
- You're good to go! You could also set up Card Conjurer in a more traditional method using WAMP, Docker, XAMPP, etc.


[![Donate](https://img.shields.io/badge/Donate-PayPal-blue.svg?longCache=true&style=popout)](https://www.paypal.me/kyleburtondonate
) ← Help out Card Conjurer's original creator, Kyle. We love you buddy.


## Start with Docker (http://localhost:4242/)

<details>
  <summary>Install Make on Ubuntu</summary>

  ```bash
  $ sudo apt update
  ```

  check is make installed

  ```bash
  $ make -version
  ```

  after run this command, you got the following error? 
  
  - **bash: /usr/bin/make: No such file or directory**

  then follow with the next step, otherwise skip the next commands

  ```bash
  $ sudo apt install make
  ```

### Troubleshooting's? 
 * Follow this guide https://linuxhint.com/install-make-ubuntu/
</details>

<details>
  <summary>Install Make on Mac</summary>

  check is make installed

  ```bash
  $ make -version
  ```

  after run this command, you got the following error? 
  
  - **zsh: command not found: make**

  then follow with the next step, otherwise skip the next commands

  ```bash
  $ (sudo) brew install make
  ```
</details>

<details>
  <summary>Install Make on Windows</summary>

  Follow this Guide
  https://sp21.datastructur.es/materials/guides/make-install.html#windows-installation
</details>

* go to the downloaded/ cloned folder with your terminal/ powershell (windows) and run the following command

```bash
$ make start
```

Open your Browser with the following URL 

http://localhost:4242/

### Important

Be sure, that you are running Docker Desktop under Windows or Mac before you can run the make command.

## Settings

Open **Settings** from the navigation menu to change:

* **UI** - the size of the interface, text, card preview, and frame thumbnails.
* **Defaults** - the frame that new cards start with, and the set symbol, position, and scale to use for each rarity.

You can also save these from the Card Creator: "Save as Default Frame" is in the Frame tab, and "Save as Default Set Symbol" is in the Set Symbol tab.

Settings are saved in your browser. For developers: settings are defined in `js/settings.js`, and their controls are in `js/settingsPage.js`.

## Saved Cards

Start Card Conjurer with `launcher.exe` (Windows) or `python3 launcher.py` (any system with Python 3) to save your works in progress as files. They go in `Card Conjurer/Saved Cards` in your user folder, with one folder per card that holds its images and a `card.json` file. In the Import/Save tab, use **Save Card**, **Open Card**, and **Delete Card** to manage them, and **Open Folder** to see the files. The only limit is the free space on your drive.

### Importing a deck

Paste a decklist into the Import/Save tab to save a card for everything in it, with the name, mana cost, type, rules text, power/toughness, and loyalty filled in from Scryfall. Nicknames and flavor text are left out. Each card gets the version of your default frame that suits its colors and type, as long as that frame comes in different colors. Planeswalkers use the standard planeswalker frame.

* Each deck has its own folder in `Saved Cards`, so the same card can have different art in different decks. A card that you load from a deck is saved back to that deck.
* Basic lands are skipped. So are cards that the deck already has, so importing an updated list only adds what's new. To switch a deck that you imported earlier to your current default frame and set symbols, import it again with "Also update existing cards" checked. Art and text are kept, and so are frame images and set symbols that you changed.
* Imported cards only bring their rarity, and get your default set symbol for it. The symbol of the card's own set is never used. If you don't have a default for a rarity, those cards have no symbol. A locked set symbol takes priority over your defaults.
* Symbols for sets that aren't included with Card Conjurer come from hexproof.io, which needs an internet connection.
* Each side of a double-faced card, and each half of a split or adventure card, is saved as its own card.

This needs the launcher. For developers: it's in `js/deckImport.js`.

To use another location, set the `CARD_CONJURER_SAVES` environment variable to a folder before starting the launcher.

Cards are saved in your browser (up to about 5MB in total) if you run the site another way, such as with Docker, or with `launcher-macos` or `launcher-linux`, which were built before this feature was added. Cards that are already in your browser can be moved to the folder from the Import/Save tab.

For developers: `card_store.py` reads and writes the files, `launcher.py` makes them available to the site, and `js/cardStorage.js` is the browser's side. After changing either Python file, rebuild the launcher with `pip install pyinstaller` and `python -m PyInstaller launcher.spec`, then copy it here from the `dist` folder. PyInstaller can only build for the system it runs on.

## Print & Publish

Open **Print & Publish** from the navigation menu to prepare a whole folder of finished card images at once:

* **Physical Printing** adds a black bleed edge (1/8 inch by default) to each card. The results go in a new `_bleed` folder.
* **Digital Publishing** creates a square thumbnail of each card (800 x 800 by default). The results go in a new `_thumbs` folder.

Both folders are created inside of the one you choose, and your original images aren't changed. Preparing the same folder again replaces the earlier results. An existing bleed edge is detected from the image's proportions: print files won't get a second one, and thumbnails have it trimmed off.

This page needs Microsoft Edge, Google Chrome, or another browser that can save to folders. For developers: it's all in `js/prepPage.js`.

## Using Local Images

If your cards are saved in your browser and have a lot of custom images, you might hit its data limit (about 5MB).

You can avoid this by putting the image files in the `local_art` directory of this repo. Then, when selecting the image in the Art tab of the card creator, instead of uploading the image you can type the file name in the "Via URL" field. This will use the image directly from the `local_art` directory instead of needing to store the whole image in the save file.

For example if you add the file:
`cardconjurer/local_art/my_art.jpg`

You can load it in the "Via URL" box by typing:
`my_art.jpg`
then hitting enter.
