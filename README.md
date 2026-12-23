# Rezistor

PWA aplikace, která přes fotoaparát mobilu čte barevný kód rezistoru a rovnou ukazuje jeho hodnotu.

**Použití:** otevři stránku v mobilu, povol kameru a namiř ji na rezistor tak, aby jeho tělo vyplnilo rámeček. Nahoře se objeví hodnota a tolerance, pod rámečkem rozpoznané barvy i s tím, co která znamená. Rozeznané pruhy se rovnou vyznačují v obraze a přečtená hodnota zůstane na obrazovce, dokud se nepřečte jiná. Rezistor může být v rámečku i mimo střed a nakloněný. Přes „Přidat na plochu“ se dá nainstalovat jako aplikace a funguje i offline.

Umí rezistory se 3 až 6 pruhy s béžovým i modrým tělem. Orientaci (odkud se čte) pozná sama.

## Vývoj

Čisté HTML/JS, bez build kroku:

```sh
python3 -m http.server 8000
```

Kamera v prohlížeči funguje jen přes HTTPS nebo na `localhost`.

- `analyzer.js`: rozpoznání pruhů a výpočet hodnoty
- `app.js`: kamera a zobrazení
- `sw.js`: offline cache (při změně souborů zvyš `CACHE`)
