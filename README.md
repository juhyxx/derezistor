# Rezistor

PWA aplikace, která přes fotoaparát mobilu čte barevný kód rezistoru a rovnou ukazuje jeho hodnotu. Rozhraní aplikace je anglicky.

**Použití:** otevři stránku v mobilu, povol kameru a namiř ji na rezistor tak, aby ležel ve čtvercovém rámečku. Nahoře se objeví hodnota, tolerance, řada (E12, E24, E96) a typ podle barvy těla (béžové = carbon film, modré = metal film), pod rámečkem rozpoznané barvy i s tím, co která znamená. Přečtená hodnota zůstane na obrazovce, dokud se nepřečte jiná; každé nové přečtení pípne, i když vyjde stejná hodnota jako minule; na Androidu telefon i zavibruje. Rezistor může v rámečku ležet v libovolném směru. Přes „Přidat na plochu“ se dá nainstalovat jako aplikace a funguje i offline.

Umí rezistory se 4 až 6 pruhy s béžovým i modrým tělem. Orientaci (odkud se čte) pozná sama. Svítilna se zapne sama. Zoom je 3× (telefon drž asi 25 cm od rezistoru); tlačítkem se dá přepnout na 2×, 1,5× nebo 1× a pak je potřeba jít blíž. Proužek v rámečku ukazuje ostrost obrazu (zelený = ostré). Neostrý obraz se aplikace pokusí doostřit; hodnotu z něj vezme, jen když vyjde stejně pro víc odhadů rozmazání. Zatřesením telefonu se naměřená hodnota smaže (na iPhonu je potřeba jednou klepnout a povolit přístup k pohybu).

## Vývoj

Čisté HTML/JS, bez build kroku:

```sh
python3 -m http.server 8000
```

Kamera v prohlížeči funguje jen přes HTTPS nebo na `localhost`.

- `analyzer.js`: rozpoznání pruhů a výpočet hodnoty
- `app.js`: kamera a zobrazení
- `sw.js`: offline cache (při změně souborů zvyš `CACHE`)

## Testy

`test/images` obsahuje fotky rezistorů z internetu (Wikimedia Commons, Flickr; autoři a licence v `test/images/ATTRIBUTION.md`), `test/cases.json` polohu těla a správné pruhy každého rezistoru. Test každý rezistor čte jako aplikace (čtvercová oblast kolem něj, natočení neznámé) a navíc fotku otáčí o několik úhlů:

```sh
node test/run.mjs        # souhrn a seznam chybných
node test/run.mjs -v     # i co přesně se přečetlo
node test/run.mjs -d     # uloží výřezy do test/.cache/dump
```

`test/tape` jsou vlastní fotky rezistorů na páskách s natištěnou hodnotou (31 fotek, 244 rezistorů, 28 hodnot; polohy a pruhy v `test/tape.json`), `test/phone` výřezy z telefonu:

```sh
node test/tape.mjs       # -v vypíše chybná čtení
node test/phone.mjs
```

JPEG se převádí přes `sips`, takže testy běží na macOS.

## Ladění

S `?debug=1` v adrese posílá aplikace každou sekundu na server (`POST /log`), co vidí: barvy pruhů, jejich zařazení, výsledek a výřez obrazu. Na GitHub Pages se data nikam neuloží; k testu na mobilu slouží lokální HTTPS server:

```sh
python3 dev/server.py     # vypíše adresu https://<IP Macu>:8443/?debug=1
```

Při prvním spuštění vytvoří self-signed certifikát (Safari ho jednou odsouhlasí přes „Zobrazit podrobnosti → navštívit web“). Log jde do `dev/debug.log`, výřezy do `dev/debug.log.img/`.
