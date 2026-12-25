# Recept Studio — od Instagram brenda do tri gotove objave

[![CI](https://github.com/milan-stanojevic-rs/gymbeam-recept/actions/workflows/ci.yml/badge.svg)](https://github.com/milan-stanojevic-rs/gymbeam-recept/actions/workflows/ci.yml)

Web aplikacija i CLI koji iz kratkog brifa analiziraju brend, planiraju tri Instagram objave, izrađuju ih (karusel, slika, reel), provjeravaju kvalitetu i slažu paket za predaju. Svaka faza sprema svoj rezultat, pa se rad može nastaviti od bilo koje spremljene faze.

**Demonstracija:** GymBeam Hrvatska — [@gymbeamhr](https://www.instagram.com/gymbeamhr/), [gymbeam.hr](https://gymbeam.hr/)

**Zašto GymBeam Hrvatska:** vlastiti proizvodi s bogatim stranicama (sastav, nutritivne vrijednosti, cijene u strukturiranim podacima) daju činjenice koje se mogu provjeriti, a profil ima jasan vizualni identitet (narančasto-crna paleta, edukativni karuseli, kratki reelovi). To je dobar test za ono što je najteže: točnost proizvoda i dosljednost brenda.

**Rezultat demonstracije:** karusel (7 slajdova), reel (19 s, sa zvukom) i pojedinačna slika · 41 provjerena činjenica s izvorom · ocjene dvaju AI recenzenata 3,9 / 3,3 / 4,0 od 5 (reel je označen za doradu) · oko 25 minuta rada modela · 9,34 $ ukupnog troška AI poziva.

## Predani materijali

| Što | Gdje |
|---|---|
| Kratki PDF s uputama i osvrtom | [`docs/Recept_GymBeam_Milan_Stanojevic.pdf`](docs/Recept_GymBeam_Milan_Stanojevic.pdf) |
| Tri gotove objave (slike, video, opisi, alt tekst), ulazne reference, izvori, promptovi i međurezultati svih faza | ZIP paket `gymbeam-hrvatska-paket.zip` (poveznica u e-mailu predaje) |
| Recept (kod i promptovi) | ovaj repozitorij; promptovi su u `prompts/` |

Objave u paketu: **Objava 1** — karusel (7 slajdova, cilj: spremanja) · **Objava 2** — reel 19 s (cilj: komentari) · **Objava 3** — slika (cilj: interes za kupnju). Format, cilj i obrazloženje svake objave nalaze se u `OBJAVE.md` unutar paketa.

## Ključna ideja

AI radi ono u čemu je dobar, a kod jamči ono što mora biti točno.

| Što | Tko to radi | Zašto |
|---|---|---|
| Cijene, nazivi, slike proizvoda | **kod** (JSON-LD / meta podaci sa stranice proizvoda) | LLM ne smije „pogađati” cijene |
| Analiza tona, stila, publike | **Claude agent** s alatom `fetch_page` + snimke Instagrama | Interpretacija je posao modela |
| Svaka „provjerena” tvrdnja | **kod** traži doslovni citat u spremljenom tekstu izvora | Ako citata nema, tvrdnja automatski postaje pretpostavka |
| Scene i video | **Nano Banana 2** i **Veo 3.1 Fast** preko **fal.ai** (ili izravno Google Gemini API) | Fotorealistične scene; pružatelj se bira u `.env` |
| Logo, tekst na slikama, pakiranje | **kod** (Satori → PNG) sa stvarnim packshotom | Etiketa i logo su uvijek točni, bez AI grešaka u slovima |
| Proizvod u sceni (naslovnica karusela, slika) | model slika uz stvarni packshot kao referencu → **AI provjera vjernosti** → rezervni put | Ako etiketa nije identična, koristi se stvarni packshot u kartici |
| Odabir packshota | **kod** boduje bijelu pozadinu kandidata, **Claude** prepoznaje pravi proizvod | Stranice proizvoda sadrže i bannere i slike drugih proizvoda |
| Provjera kvalitete | deterministička pravila + AI recenzent (vision) | Dimenzije, cijene, hashtagovi, jezik, vjernost brendu |

## Pokretanje (macOS)

Potrebno: **Node 20.12+**, **Docker Desktop**, **FFmpeg** (`brew install ffmpeg`), API ključ za **Anthropic** te ključ za **fal.ai** (`FAL_KEY`) ili **Google AI Studio** s plaćenom razinom (`GOOGLE_API_KEY`).

```bash
cp .env.example .env.local        # upiši ANTHROPIC_API_KEY i FAL_KEY (ili GOOGLE_API_KEY)
npm install
docker compose up -d              # PostgreSQL na portu 5433
npm run doctor                    # provjera: Node, FFmpeg, baza, ključevi, dostupnost modela
npm test                          # jedinični testovi (23)
npm run typecheck                 # provjera tipova
```

### Ulazne reference (ljudski korak)

Instagram nije javno čitljiv bez prijave, pa su vizualni ulaz snimke zaslona. Snimke i logo brenda nisu dio javnog repozitorija; za ponavljanje demonstracije kopiraj ih iz mape `ulazi/` u predanom ZIP paketu:

```bash
cp <paket>/ulazi/logo.png <paket>/ulazi/instagram-0*.png inputs/gymbeam-hr/
```

1. `inputs/gymbeam-hr/logo.png` — službeni logo (PNG s prozirnom pozadinom ili SVG).
2. `inputs/gymbeam-hr/instagram-01.png` … `instagram-06.png` — snimke profila (mreža) i nekoliko pojedinačnih objava s vidljivim opisom.

Za drugi brend iste datoteke učitavaju se izravno u formi web aplikacije.

### Modeli i postavke

| Namjena | Model / alat | Postavka u `.env.local` |
|---|---|---|
| Analiza, plan, opisi, provjera | Claude Sonnet 5.5 | `ANTHROPIC_MODEL=claude-sonnet-5-5` |
| Scene s proizvodom | Nano Banana 2 (fal.ai), 2K, 4:5 i 9:16 | `FAL_IMAGE_MODEL=fal-ai/nano-banana-2` |
| Video za reel | Veo 3.1 Fast (fal.ai), 8 s po sceni, 720p, sa zvukom | `FAL_VIDEO_MODEL=fal-ai/veo3.1/fast`, `REEL_MAX_SCENES=2`, `REEL_RESOLUTION=720p` |
| Tekst, logo, pakiranje na slikama | Satori, Resvg, Sharp (kod) | — |
| Montaža reela | FFmpeg | `VIDEO_MODE=auto` |
| Provjera kvalitete | dva neovisna recenzenta | `QA_REVIEWERS=2` |
| Zaštita troška | — | `RUN_BUDGET_USD=15` |

Sve postavke s opisima nalaze se u [`.env.example`](.env.example).

### Web aplikacija (preporučeno)

```bash
npm run dev:all                   # web na http://localhost:3000 + worker
```

1. Na početnoj stranici **Učitaj primjer** (GymBeam Hrvatska) ili ispuni vlastiti brif u četiri koraka → **Pokreni recept**.
2. Faze se izvršavaju u pozadinskom redu poslova; status, zapisi i trošak osvježavaju se uživo.
3. Nakon faze **Plan sadržaja** pregledaj tri koncepta → **Odobri plan** ili upiši komentar i plan se dorađuje.
4. U fazi **Izrada objava** svaku objavu pregledaj u pregledu Instagrama te je odobri ili odbij s komentarom (komentar ulazi u buduće planove kao „lekcija”).
5. **Isporuka** → **Preuzmi paket (ZIP)**.

### Sučelje

- **Brif u četiri koraka** (brend, proizvodi i publika, smjer, vizualni ulazi) s primjerima u svakom polju.
- **Provjera adresa pri unosu:** web-stranica i stranice proizvoda moraju se učitati; za Instagram se provjerava format i postojanje profila koliko Instagram dopušta bez prijave.
- **Provjera obaveznih polja** pri pokretanju: sva neispravna polja označavaju se odjednom, s porukom na hrvatskom ispod svakog polja, a stranica se pomiče do prvog.
- **Prevlačenje datoteka** za logo i snimke profila, s pregledom odabranih slika.
- **Primjer rezultata** na početnoj stranici: tri gotove objave zadnjeg potpunog izvođenja.
- **Pregled svake faze:** paleta brenda, provjerene činjenice i pretpostavke s izvorima, plan s obrazloženjem, objave u okviru Instagrama, ocjene recenzenata, odluke tijekom izrade.
- **Vrijeme i trošak** po fazama i ukupno; **usklađenost sa zadatkom** u fazi isporuke.
- **Brisanje izvođenja** uz potvrdu (izvođenje koje se upravo izvršava ne može se obrisati).
- **Prilagođeno mobitelu**, s poštovanjem postavke smanjenog pokreta (`prefers-reduced-motion`).

### CLI (bez web sučelja)

```bash
npm run recipe -- --brief briefs/gymbeam-hr.json                   # staje nakon plana i čeka odobrenje
npm run recipe -- --run <id> --auto-approve                        # nastavi od spremljene faze
npm run recipe -- --run <id> --from plan --feedback "manje teretane, više kuhinje"
npm run recipe -- --brief briefs/gymbeam-hr.json --auto-approve    # cijeli recept bez zaustavljanja
```

## Faze

| # | Faza | Ulaz | Što radi | Izlaz (`data/runs/<id>/faze/`) |
|---|---|---|---|---|
| 1 | Brif | `briefs/*.json` ili forma, logo, snimke | Zod validacija, kopiranje referenci, AI pregled praznina u brifu | `00-brief.json` |
| 2 | Analiza | brif, web trgovina, snimke Instagrama | Kod dohvaća stranice i strukturirane podatke proizvoda te preuzima packshotove; Claude agent analizira ton, vizual, publiku i teme; kod provjerava citate | `01-research.json`, `sources/` |
| 3 | Plan | analiza (samo provjerene činjenice) | Tri objave: cilj, format, koncept, obrazloženje, tekstovi, promptovi; validacija pravila i samoispravak; **ljudsko odobrenje** | `02-plan.json` |
| 4 | Izrada | plan, analiza, reference | Scene (Nano Banana 2), video (Veo 3.1 Fast), slaganje teksta, logotipa i packshota (Satori), montaža reela (FFmpeg), opisi objava (Claude) | `03-produce.json`, `posts/` |
| 5 | Provjera | gotove objave | Dimenzije, trajanje, opis ≤ 2200 znakova, hashtagovi, cijene samo provjerene, reference na činjenice, AI provjera tvrdnji, dva neovisna AI recenzenta vizuala (5 kriterija); prolaz: prosjek ≥ 3,8 i nijedna ocjena ispod 3 | `04-qa.json` |
| 6 | Isporuka | sve faze | Paket: objave + opisi, `OBJAVE.md`, analiza, plan, QA, troškovi, izvori, promptovi, međurezultati | `export/`, `*-paket.zip` |

Ponovno pokretanje faze automatski poništava faze iza nje. Generirane slike i video spremaju se u keš po hashu prompta i referenci, pa ponavljanje bez promjene prompta ne košta ništa.

## Arhitektura

```
Next.js (React) ──► API rute ──► PostgreSQL: runs · phase_results · jobs · ai_calls · post_feedback
                                      ▲
worker (tsx) ── SELECT … FOR UPDATE SKIP LOCKED ── izvršava faze ──► data/runs/<id>/…
   ├─ Claude: strukturirani izlazi (tool use + Zod), agent s alatima
   ├─ fal.ai: Nano Banana 2 (slike) · Veo 3.1 Fast (video); alternativno Google Gemini API
   └─ Satori/Resvg, Sharp, FFmpeg: deterministički render i montaža
```

- **Red poslova** na PostgreSQL-u (`SKIP LOCKED`), s ponovnim pokušajima, odgodom i oporavkom prekinutih poslova; bez dodatnog brokera.
- **Strukturirani izlazi:** svaka AI faza vraća JSON validiran Zod shemom; greške validacije vraćaju se modelu kao `tool_result` za samoispravak.
- **Praćenje troška:** svaki AI poziv bilježi model, tokene ili jedinice, latenciju, keš i procijenjeni trošak; `RUN_BUDGET_USD` zaustavlja izvođenje prije prekoračenja.
- **Sigurnost:** agent smije dohvaćati samo domenu brenda (allowlist), ključevi su samo u `.env.local`, posluživanje datoteka zaštićeno je od path traversala, a provjera adresa u formi odbija lokalne i privatne adrese.

## Što može varirati pri ponavljanju

Pikseli, formulacije i konkretni koncepti razlikovat će se između izvođenja. Stalno ostaje: tri formata, točan logo i pakiranje, paleta brenda, provjerene činjenice i QA kriteriji. Ishod ovisi i o trenutnom sadržaju gymbeam.hr (npr. aktivna kampanja) te o snimkama Instagrama u `inputs/`.

## Struktura

```
app/                   Next.js sučelje i API rute (izvođenja, faze, datoteke, provjera adresa)
src/pipeline/phases/   šest faza recepta
src/ai/                Anthropic (strukturirano, agent), fal.ai i Google (slike, video)
src/render/            predlošci objava (Satori) i slaganje slika
src/video/             FFmpeg montaža reela
src/lib/               čiste funkcije: ekstrakcija, provjera citata, pravila, troškovi
prompts/               svi promptovi kao datoteke (dio recepta)
briefs/                primjer brifa
tests/                 jedinični testovi (vitest): ekstrakcija, pravila, predlošci, spajanje recenzija
```

## Česti problemi

| Simptom | Uzrok i rješenje |
|---|---|
| `429 RESOURCE_EXHAUSTED … free_tier … limit: 0` | Google besplatna razina ne dopušta modele slika. Postavi `FAL_KEY` ili uključi plaćenu razinu. |
| Veo nije dostupan | Recept automatski prelazi na animirane fotografije (`VIDEO_MODE=auto`); `stills` to forsira. |
| `UPOZORENJE — packshot nije pronađen` | Na stranici nema čiste slike proizvoda. Dodaj `"packshot": "inputs/…png"` uz proizvod u brifu. |
| Faza je pala usred izvođenja | `npm run recipe -- --run <id>` nastavlja od zadnje spremljene faze; generirane slike i video uzimaju se iz keša. |

## Što je pošlo krivo i kako je riješeno

| Problem | Uzrok | Rješenje |
|---|---|---|
| API odbija strukturirani izlaz | Model ne podržava prisilni `tool_choice` | Dobrovoljan poziv alata, Zod validacija i povrat greške modelu na samoispravak |
| Pogrešan packshot (banner, pa čips umjesto proteina) | Heuristika „najbjelja pozadina” točna po mjeri, kriva po smislu | Kod sužava izbor, Claude prepoznaje proizvod, kod provjerava odluku |
| č, š, ž kao kvadratići; tekst izvan ruba | Podskupovi fonta; `content-box` dodaje margine na širinu | Spojeni Montserrat s punim hrvatskim skupom znakova, `border-box`, broj i jedinica u istom retku |
| Recenzent obara točne tvrdnje | Recenzent nije znao koje je činjenice kod već provjerio | Recenzent dobiva popis provjerenih činjenica i ocjenjuje vizual, jezik i cilj |
| Ista objava dobiva 3,8 pa 3,0 | Jedan AI recenzent je bučan | Dva neovisna recenzenta, pravilo prolaza i konačna odluka urednika |
| Google ne dopušta generiranje slika bez plaćene razine | Plaćena razina u Srbiji traži PIB | fal.ai adapter za iste modele; pružatelj se bira u `.env` |

## Usklađenost sa zadatkom

| Zahtjev | Kako ga recept ispunjava |
|---|---|
| Boje brenda | Faza analize izvlači paletu iz snimki profila i weba; svi predlošci koriste te boje, a boja teksta bira se prema kontrastu. |
| Stil brenda | Opis foto stila i prikaza proizvoda iz analize ulazi u svaki zahtjev za sliku i video. |
| Ton | Analiza izvlači način obraćanja i vokabular; opisi objava pišu se prema njima. |
| Vlastita kreativnost | Polje „Kreativni smjer”, plan koji čovjek odobrava i dokumentirana dorada (100 g ili porcija). |
| Točan logo | Logo se nikad ne generira; kod ga kao datoteku slaže na svaku objavu. |
| Točan proizvod, pakiranje i etiketa | Stvarni packshot s weba služi kao referenca; Claude provjerava vjernost etikete (ocjena ≥ 4), a nakon dva neuspjela pokušaja koristi se kartica sa stvarnom fotografijom. U reelu se proizvod ne generira, nego se pojavljuje samo stvarni packshot na završnom kadru. |
| Identitet osoba | Isto lice ne pojavljuje se u više scena reela (ruke, detalji, silueta), pa identitet ne može „skliznuti”. Osobe nisu obavezne. |
| Bez izmišljenih svojstava i cijena | Činjenica vrijedi samo uz doslovni citat pronađen u spremljenom izvoru; ostalo je pretpostavka. Cijene samo iz strukturiranih podataka trgovine. Opisi prolaze dodatnu provjeru činjenica. |
| Bez izjava stvarnih osoba | Promptovi plana i opisa zabranjuju citate, preporuke i izjave stvarnih osoba i influencera te prikaz prepoznatljivih stvarnih osoba. |
| Demonstracija | Ništa se ne objavljuje; rezultat je ZIP paket spreman za predaju. |

## Ograničenja

- Instagram se analizira iz snimki zaslona, ne iz API-ja: nema podataka o angažmanu.
- Font brenda nije javno potvrđen; koristi se Montserrat (OFL) kao bliska zamjena, s punim hrvatskim skupom znakova u `assets/fonts`.
- AI recenzent je stohastičan: ista objava može dobiti različitu ocjenu između izvođenja. Zato ocjenjuju dva neovisna recenzenta, a konačnu odluku donosi urednik: odobrava plan te svaku objavu odobrava ili odbija s komentarom.
- Cijene se ne stavljaju na slike jer se brzo mijenjaju (npr. Black Friday); u opisu su dopuštene samo ako su potvrđene u strukturiranim podacima.
- Video modeli izobličuju etikete, pa se proizvod u reelu pojavljuje samo u završnom kadru kao stvarni packshot.
- Cijene u praćenju troška su procjene iz `.env` (`PRICE_*`), ne račun pružatelja.
