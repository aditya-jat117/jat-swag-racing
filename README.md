# JAT SWAG 3D RACING — HR 16 Highway

Haryana rural highway ka 3D endless racer. Pure HTML + CSS + vanilla JS + Three.js (r128).
Koi build step nahi, koi server nahi — `index.html` pe double click.

---

## Kaise chalao

1. Folder `JatSwagRacing/` ko kholo.
2. `index.html` pe double-click karo.
3. **CHALA DE THAR!** dabao.

Internet chahiye sirf pehli baar Three.js CDN load hone ke liye. (Agar CDN block ho to
screen pe error dikhega — connection check karke refresh karo.)

## Controls

| Key | Kaam |
| --- | --- |
| `ArrowLeft` / `A` | Left lane |
| `ArrowRight` / `D` | Right lane |
| `Space` | Roof artillery firing (har 10m par reload) |
| `Shift` (hold) | Nitro boost — road par silver doodh-can collect karke charge bharta hai |
| `M` | Song on / off (har baar 0:00 se) |
| `Esc` / `P` | Pause / Resume |

Mobile: screen swipe karo ya niche ke arrow buttons, firing ke liye top ka FIRE
button, nitro ke liye 🔥 button (hold), song ke liye 🎵 button.

### Nitro system
Road par kabhi-kabhi bada **silver doodh-can** (100-litre tin wala can, glow ring
ke saath) milta hai — upar se guzaro to nitro tank bhar jata hai. `SHIFT` hold
karo: speed boost, FOV kick, camera neeche, exhaust se neele-narangi flames aur
zyada dhool. Charge khatam to boost band; agla can agle ~40–60 m par.

### Racing look (golden-hour template)
Poora scene late-afternoon sunset grade me hai: warm dhool-bhari fog, lambe
saye, low chase camera jo speed/nitro par FOV kholta hai, road kinare red
reflector posts, horizon par hazy pahadiyaan, aur worn high-res asphalt. Theme
Haryanvi hi hai — bas ab presentation racing-game wali hai.

---

## Asli 3D models + PBR textures

Game ke saath **27 asli low-poly 3D models** aur **6 PBR materials** ship hote hain.
Sab kuch `assets.js` me base64 embed hai, isliye `file://` se bhi turant chalta hai —
koi local server, koi CORS error, koi missing file nahi.

| Kya | Models |
| --- | --- |
| Ghar / settlement | `house_a`, `house_b`, `cottage`, `hut`, `temple` |
| Bazaar | `market`, `stand`, `sign` |
| Paani | `well`, `watertower_a`, `watertower_b` |
| Khet / gaadi | `tractor`, `cart`, `hay`, `wheat`, `corn` |
| Ped | `tree`, `palm` |
| Janwar / traffic | `cow`, `cow2`, `bull`, `sports`, `suv`, `sedan`, `hatch`, `pickup`, `truck` |

Textures: asphalt, dirt, grass, plaster, brick aur roofing-tile ke colour + normal
maps (ambientCG, CC0). Road par lane markings procedural hi rehti hain, texture
sirf surface detail deta hai.

Models async, ek-ek karke parse hote hain (staggered) — pehla frame kabhi nahi
rukta. Jab tak model ready na ho, uska procedural 3D fallback dikhta rehta hai.

### Credits / licences

- **Quaternius** — house, hut, market, stand, well, water tower, cow, bull, tree,
  palm, cart, temple, hay, sign, pickup, truck, wheat, corn, sports car, SUV,
  sedan (CC0 1.0).
- **CreativeTrio** — cottage (CC0 1.0).
- **Kay Lousberg** — water tower, taxi, car hatchback (CC0 1.0).
- **Poly by Google** — tractor, cow (CC-BY 3.0, via Poly Pizza).
- **ambientCG** — Asphalt012, Ground037, Grass004, Plaster001, Bricks051,
  RoofingTiles013A (CC0 1.0).

Saare models [Poly Pizza](https://poly.pizza) se liye gaye hain.

## Voice / sound

Folder me saari sound files **pehle se hain** — game kholte hi sab chalega:

| File | Kab bajti hai | Kya hai |
| --- | --- | --- |
| `ramram.mp3` | game start | "Ram Ram Bhai Sareya Ne!" (aapki recording) |
| `goli_chalgi.mp3` | firing ke baad | "Goli chalgi tere yaar ke!" (aapki recording) |
| `game_over.mp3` | crash | "Tera to game baj gaya!" |
| `gunshot.mp3` | har goli | **asli live-fire recording** ka crisp crack (CC0) |
| `boom.mp3` | har goli | usi shot ka heavy cannon thump (layered) |
| `blast.mp3` | gadi blast | traffic car ke explosion ka heavy dhamaka |
| `car_blast.mp3` | gadi blast | "Arre dekh, gaadi hawa mein ud gayi!" |
| `song.mp3` | 🎵 / `M` button | background song (loop) |

Apni recording daalni ho to bas yahi naam rakh ke file replace kar do — game
automatically wahi bajayega (duration/size koi limit nahi).

### Roof artillery

Thar ki chhat par hamesha ek bandook lagi hai: mount, shield plates, ammo box,
barrel + muzzle brake. `SPACE` dabate hi barrel recoil karta hai, muzzle se aag
nikalti hai, dhuaan + khaali shell udta hai, screen flash hota hai, aur asli
gunshot + boom + dialogue bajta hai.

### Gadi blast (car shooting)

- Goli seedha **tumhari lane** me jaati hai. Saamne ~50 m ke andar koi car ho to
  beam us car tak jaata hai, car **blast** hoti hai aur hawa me ud ke road ke
  kinare par gir jaati hai (spin + dust + debris ke saath).
- Blast par screen shake, fireball, dhuaan, chingari, shell debris aur alag
  dhamaka sound — phir dialogue "Arre dekh, gaadi hawa mein ud gayi!".
- **Gaay ko goli kabhi nahi lagti** — cow target list me hi nahi hai. Cow se
  takrao to wahi purana rule: *"Gaay Bilkul Safe Hai, Teri Thar Thuk Gayi!"*
- Miss ho jaye to koi problem nahi — agla shot 10 m baad ready.

### Desi roadside (Haryana feel)

Har scenery segment me ek special "hero" prop randomly aata hai:

- **Tau ji** charpai par baith ke hukka peete hue — hukke se dhuaan bhi uthta hai.
- **Overhead water tank** — asli 3D water-tower model, concrete stilts + ladder.
- **Courtyard** — mud boundary wall, lohe ka gate, tulsi ka pot aur clothesline.
- **Hand pump** with bucket, lota-style trough aur concrete base.
- **Desi tractor** — asli 3D tractor model (CC-BY, Poly by Google).
- **Bhains** mustard ke khet me khadi.
- **Painted brick wall** — "JAT / HR 16 SWAG" ya "RAM RAM / JAT CHORA".
- **Village well, bazaar, market stall, temple, hut, bullock cart aur town sign**
  — sab asli 3D models me.

Inke saath regular khet, **mud-plaster village ghar** (flat chhat, parapet,
chhajja, lakdi ka darwaza), asli model wale ghar/ped, bijli ke khambhe, haystack,
shoulder ke patthar aur sookhi ghaas ke jhund bhi chalte rehte hain. Road par ab
**modern luxury traffic** (sports car, SUV, sedan) luxury paints me chalta hai,
saath me behtar cow model aur dense settlement rehte hain. Start screen ke peeche
aapki bheji hui village reference image
(`village_ref.webp`) cinematic slow-zoom me dikhti hai.

### Song button

- HUD ka 🎵 button ya start screen ka **SONG ON / OFF**, ya keyboard `M`.
- Jab bhi ON karo — song **hamesha 0:00 se** shuru hota hai, kahin se resume nahi.
- OFF karte hi band + 0:00 par reset. Beech me on/off karte raho, koi problem nahi.
- Song koi permanent nahi — game start, crash, restart se ye apne aap nahi chalta,
  sirf tumhare button se.

> **Sound nahi aa raha?** (1) HUD ka 🔇 button check karo, (2) browser tab mute
> na ho, (3) pehli baar **CHALA DE THAR!** button *click* se dabao — browser
> rules ke hisaab se sound sirf user click ke baad chalta hai.
>
> File delete / rename ho jaye to `.play()` ka promise catch ho jata hai aur
> subtitle ko browser ki Hindi voice bol deti hai — game kabhi crash nahi hota.

> Gun shot credit: BigSoundBank "Shotgun: Shots" #0532 by Joseph Sardin — CC0
> (public domain). Trimmed + mastered for the game; `blast.mp3` is a pitched-down,
> echo-heavy derivative of the same recording.

---

## Tuning (game.js ke top me `CONFIG`)

- `startSpeed` / `maxSpeed` — shuruaati aur maximum speed (m/s)
- `speedPerMeter` — distance ke saath speed kitni badhe
- `fireEveryMeters` — firing ka cooldown (default 10 m)
- `segmentLength` / `segmentCount` — scenery density (zyada = heavy)
- `laneWidth` / `laneX` — lane geometry

## Files

```
JatSwagRacing/
├── index.html        ← UI, HUD, screens, audio slots
├── style.css         ← desi HUD + start/game-over styling
├── game.js           ← Three.js world, physics, spawning, audio, logic
├── assets.js         ← embedded 3D models + PBR textures (base64)
├── ramram.mp3        ← "Ram Ram Bhai Sareya Ne!"
├── goli_chalgi.mp3   ← "Goli chalgi tere yaar ke!"
├── game_over.mp3     ← "Tera to game baj gaya!"
├── gunshot.mp3       ← real gunshot crack (CC0)
├── boom.mp3          ← heavy cannon thump
├── blast.mp3         ← car explosion dhamaka
├── car_blast.mp3     ← "Arre dekh, gaadi hawa mein ud gayi!"
├── song.mp3          ← background song (loop)
├── village_ref.webp  ← start-screen village backdrop (aapki bheji image)
└── README.md
```

## Notes

- Cow kabhi marta nahi. Crash cow se ho to cow wahi khadi rehti hai aur Thar ki
  game over hoti hai: *"Gaay Bilkul Safe Hai, Teri Thar Thuk Gayi!"*
- Goli sirf traffic car ko lagti hai; hit car hawa me ud ke roadside par girti hai.
- `HR 16 JAT` number plate HTML5 Canvas se generate hoti hai — koi image file nahi.
- Duniya ke ghar, ped, tractor, cow, bazaar, well aur traffic asli embedded 3D
  models hain; baaki HUD, road markings, signs, textures ke fallback aur effects
  procedural hain. Sab kuch offline chalta hai (CDN cache ke baad).
- File size badhne ka kaaran `assets.js` hai — usme models/textures base64 me hain.
  Isse `file://` par bhi sab load hota hai, server ki zaroorat nahi.

Jai Jat! 🚙💨
