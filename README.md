# Solis Bay 1986

An original open-world crime-action game that runs in the browser, built with [Three.js](https://threejs.org/). It's set on a neon 1980s coast. Mateo Vega was left for dead in the harbor, and he works his way up from nobody to kingpin. Your choices decide who your allies are and which of three endings you get.

**Play it:** https://raiyano.github.io/solis-bay-1986/ (once GitHub Pages is switched on, see below)

Everything is drawn in code: no downloaded models, textures or music. Voices use your browser's built-in text-to-speech, so they sound robotic.

## Features

- **Story missions** that run in order. Many of them ask you to make a choice, and those choices change your allies, the fights you face and the ending.
- **A city to explore.** It has Ocean Drive, downtown, the harbor, and West Solis with an airport and the Fort Calloway army base.
- **Vehicles:** sports cars, muscle cars, taxis, vans, pickups, convertibles, police cars, tanks, planes, helicopters and speedboats. A parachute lets you bail out of aircraft.
- **A wanted system.** Crimes only count if someone sees them. Witnesses call the police, and police on foot, cars, a helicopter, and at 5 stars the army come after you.
- **Robberies.** You can hold up stores, and rob the First Coral Bank vault.
- **Buildings you can enter:** a safehouse, a bodega, a gun shop, a bank, a diner and a nightclub.
- **Shops, inventory and more:** an inventory with armour and outfits, a car dealer, a garage, side jobs, a phone, a map with a GPS waypoint, and a radio.
- **Weather and time:** a day and night cycle, rain and storms, and a photo mode.

## What's new in the big upgrade

- **Runs on High by default.** Merged car meshes, instanced far crowds, near-only shadows, and on phones capped resolution, cheaper bloom and no ambient occlusion. If the frame rate still drops, the game lowers resolution, then effects, then the quality level.
- **Easier on phones.** Smaller buttons, a four-button top bar, FIRE that locks onto the nearest threat and keeps shooting, a LOCK toggle with a reticle, +HP only when hurt, and one-tap GPS chips on the map.
- **Better driving.** Smooth keyboard steering, light grip and stability assists, glancing wall hits slide instead of bounce, and drift scoring that pays cash.
- **Palmetto Heights.** A new north district with suburbs, a mall, a stadium, a motel, a golf park, a school, a fire station, a chapel and more hotels on Ocean Drive.
- **14 interiors.** New: mall, hospital, gym, motel room, arcade, record store, chapel and hotel lobby, each with something to do.

## Play on your phone

Open the live site in Safari or Chrome. On Android (and iPad) the game goes fullscreen when you press play, and Chrome offers to install it as an app. On iPhone, Safari can't hide its bars for a web page, so tap Share, then Add to Home Screen, and launch from the new icon for a true fullscreen app. Portrait and landscape both work. Pause, Touch controls has button size, look speed, a left-handed layout, push-to-sprint, tilt steering and vibration.

## Controls

### Keyboard and mouse

| Key | Action |
| --- | --- |
| WASD | Move or drive |
| Mouse | Look (click the game to capture the mouse) |
| RMB / LMB | Aim / shoot |
| 1-4 or mouse wheel | Switch weapon |
| R | Reload (radio in a car) |
| G | Pipe bomb |
| Shift | Sprint or nitrous |
| Space | Jump or handbrake |
| F | Enter, exit or steal a vehicle |
| E | Talk, start a mission, shop, enter a door |
| Tab | Inventory |
| H | Medkit |
| M | Map (click to set a GPS waypoint) |
| C | Phone |
| X | Adrenaline (slow motion) |
| Q | Horn in a car |
| T | Skip an hour |
| P | Photo mode |
| Esc | Pause and settings |

### Aircraft and boats

- **Helicopter:** Space climbs, Shift descends, W/S fly forward and back, A/D turn.
- **Plane:** W/S throttle, A/D bank, Space climbs, Shift dives.
- **Parachute:** press F above 25 m to jump out, then Space to open the chute.
- **Speedboat:** W/S throttle, A/D steer, Shift boosts. Slow down near the beach and press F to get out.

### Robberies

Hold right mouse on a clerk until the till is empty. This trips a silent alarm.

### Phones and tablets

- **Move:** use the left thumb on the joystick.
- **Look:** drag anywhere on the right side of the screen.
- **Everything else:** use the on-screen buttons (fire, aim, jump/brake, run/nitro, car, use, reload, gun, bomb), plus pause, map, phone, items, medkit and horn along the top.

Landscape works best. Phones start on Low quality.

A gamepad (Xbox layout) works too.

## Running it locally

It's a static site, so any web server will do:

```sh
python3 -m http.server 8000
# then open http://localhost:8000
```

Opening `index.html` straight from the file system won't work, because browsers block ES modules from `file://`. Three.js loads from the jsDelivr CDN, so you need an internet connection.

## Turning on GitHub Pages

1. Make the repository public: Settings, then Danger zone, then Change visibility. GitHub Pages on a free account needs a public repository.
2. Go to Settings, then Pages. Under Build and deployment, choose **Deploy from a branch**, then **main** and **/ (root)**, and save.
3. After a minute, the game is live at `https://raiyano.github.io/solis-bay-1986/`.

## Performance

This is a browser game, so the map is much smaller than a console open-world game. If it stutters, set **Quality** to **Low** in the pause menu. **Ultra** is meant for strong desktop GPUs.

## Project layout

```
index.html          HUD, menus, styles
js/main.js          Game loop, saving, shops, phone, map
js/World.js         City, West Solis, weather, day/night
js/VehiclePhysics.js Cars, tank, plane, helicopter, boat
js/StoryMode.js     Missions, choices, endings
js/Interiors.js     Enterable buildings and robberies
js/Touch.js         Phone and tablet controls
...                 NPCs, traffic, weapons, wanted level, audio, HUD
```
