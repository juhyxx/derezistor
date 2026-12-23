# Rezistor

PWA aplikace, která přes fotoaparát mobilu čte barevný kód rezistoru a rovnou ukazuje jeho hodnotu.

**Použití:** otevři stránku v mobilu, povol kameru a namiř ji na rezistor tak, aby jeho tělo vyplnilo rámeček. Nahoře se objeví hodnota a tolerance, pod rámečkem rozpoznané barvy i s tím, co která znamená. Přečtená hodnota zůstane na obrazovce, dokud se nepřečte jiná. Rezistor může být v rámečku i mimo střed a nakloněný. Přes „Přidat na plochu“ se dá nainstalovat jako aplikace a funguje i offline.

Umí rezistory se 4 až 6 pruhy s béžovým i modrým tělem. Orientaci (odkud se čte) pozná sama. Svítilna se zapne sama a zoom je napevno 3×; telefon drž asi 25 cm od rezistoru. Proužek v rámečku ukazuje ostrost obrazu (zelený = ostré). Zatřesením telefonu se naměřená hodnota smaže (na iPhonu je potřeba jednou klepnout a povolit přístup k pohybu).

## Vývoj

Čisté HTML/JS, bez build kroku:

```sh
python3 -m http.server 8000
```

Kamera v prohlížeči funguje jen přes HTTPS nebo na `localhost`.

- `analyzer.js`: rozpoznání pruhů a výpočet hodnoty
- `app.js`: kamera a zobrazení
- `sw.js`: offline cache (při změně souborů zvyš `CACHE`)

## Ladění

S `?debug=1` v adrese posílá aplikace každou sekundu na server (`POST /log`), co vidí: barvy pruhů, jejich zařazení, výsledek a občas výřez obrazu. Slouží k testu s lokálním HTTPS serverem; na GitHub Pages se data nikam neuloží.
