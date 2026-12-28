# Pokus: strojové učení na barvy pruhů

Malá neuronová síť (26 vstupů, vrstvy 32 a 24, 12 barev) určuje barvu pruhu podle všech pruhů a těla najednou. Hodnota je pak nejpravděpodobnější platná kombinace z řady E24/E96 v obou směrech čtení. Aplikace tohle zatím nepoužívá.

```sh
node test/run.mjs      # jednou, převede testovací fotky
node test/tape.mjs     # totéž pro pásky
dev/ml/run.sh          # celý pokus
dev/ml/run.sh both     # jen varianta skutečná + umělá data
```

Učí se na `test/cases.json`, na snímcích z telefonu (`dev/debug.log.img`, vznikají s `?debug=1`) a na umělých odporech. Testuje se vždy na fotkách a odporech, které při učení nebyly. Naměřená data jdou do `data/` a do gitu nepatří.

## Výsledky (27. 12. 2026), správně / špatně

| | cizí fotky (828 čtení) | telefon (236 snímků) |
|---|---|---|
| pravidla v aplikaci | 327 / 87 | 213 / 9 |
| model (both, práh 0,4) | 327 / 67 | 177 / 25 |
| pravidla, model vetuje a doplňuje od 0,5 | 361 / 91 | 217 / 8 |

Opakovaný běh s více snímky z telefonu (260): pravidla 327 / 87 a 228 / 15, kombinace 367 / 91 a 229 / 12. Čísla se s přibývajícími snímky mění.

- Kombinace je vybraná jako nejlepší z asi 25 na stejných datech, takže její zisk je spíš horní odhad.
- Snímky z telefonu jsou jen z 8 odporů, pravidla se na ně ladila a popisky jsou odvozené z jejich čtení (aspoň o jeden pruh se smí lišit), což pravidlům nahrává.
- U 240 z 828 čtení cizích fotek nesedí počet pruhů. To určování barev neopraví.

## Druhý běh (28. 12. 2026) s páskami, správně / špatně

Přibylo 244 rezistorů s natištěnou hodnotou (`test/tape`, 2 natočení). Test je vždy na hodnotách, které při učení nebyly. Pravidla už jsou opravená podle stejných pásek, takže jsou na nich ve výhodě.

| | cizí fotky (828) | telefon (441) | pásky (488) |
|---|---|---|---|
| pravidla v aplikaci | 346 / 69 | 394 / 29 | 296 / 12 |
| samotný model, práh 0,5 | 329 / 40 | 234 / 25 | 186 / 18 |
| pravidla; když mlčí, model od 0,6 | 384 / 71 | 396 / 29 | 301 / 12 |

- Samotný model je na modrých rezistorech horší než pravidla. Jako doplněk pomáhá hlavně na cizích fotkách; práh je vybraný na stejných datech.
- Snímky 56 kΩ z prvního běhu byly ve skutečnosti 47 kΩ (špatně odhadnutý popisek), čísla z prvního běhu jsou tím zkreslená.

## Co dál

1. Natočit s `?debug=1` popsané pásky (živé snímky, ne fotky) a doplnit je do `KN` v `lib.mjs`.
2. Zlepšit hledání pruhů v obraze.
3. Přeučit a nasadit, jen když bude lepší i na nových odporech.
