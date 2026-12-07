# Neon Coast 🌴

An original open-world browser game seen from above: a tropical coastal city with neon lights, driving, police and missions.
It is inspired by open-world crime-and-driving games, but the city, names and characters are original.

## How to open
Double-click `index.html`. Nothing to install, no internet needed. Works on desktop and on phones and tablets.

## What is in the game
- A whole city: a downtown with towers, a beach strip, a market, a suburb, a port, a park and swamps
- Eight kinds of cars, traffic that obeys traffic lights, signals before turning and drives around obstacles
- Pedestrians who wait for the green light, open umbrellas in the rain, jog, and jump out of the way of a horn
- Police with up to 5 stars: line of sight, search of your last known position, officers on foot,
  roadblocks and a helicopter at four stars, and spray shops that clear the stars
- 15 story missions from four contacts (several can be open at once): taxi fares, a car delivery, tailing a truck,
  a checkpoint race, a demolition job, a police escape, a race against rivals and more
- A second act against Viper's crew, with new kinds of enemies: runners that flee from you through the streets,
  bruisers that hunt you down and ram you, and a tanker that pours oil on the road
- Two bosses: the Iron Bull (it revs, charges in a straight line, and is only weak after it buries its nose in a
  wall) and Viper himself (he runs, drops oil and mines, calls his crew, and turns around to fight)
- Upgrades at Mickey's garage that work in every car you drive: nitro, a ram bar, armor plating, all-weather tires
  and a police scanner
- Items on the road that come back after a while: repairs, nitro canisters, shields, donuts that take a wanted star
  off, and cash
- Stars: every mission is rated one to three stars by your time. Any finished mission can be replayed from the pause
  menu to beat your own best
- 26 trophies and a table of personal bests. They are kept when you start a new game
- Legend mode: finish the story and New Game+ appears in the main menu – a tougher coast with stronger enemies,
  more police, tighter clocks and bigger pay. Your upgrades come along
- An ending screen when the last mission is done: sunset, fireworks, your statistics and a street name earned by
  the way you played. It can be watched again from the pause menu
- Navigation: the arrow and a line on the radar follow the roads to the target
- Failed a mission? Press T (or tap ↻) to start it again right away. Seconds left on the clock become a speed bonus
- Side jobs you can repeat: endless taxi fares (press T in a taxi) and three time trials with medals
- 15 hidden golden flamingo statues
- Day and night with moving sun shadows, coloured street and neon lighting, lit windows, headlights
- Weather: clear, cloudy, rain, storms with lightning, and fog. Wet roads are slippery
- Particles: smoke, fire, sparks, dust, splashes, debris, confetti
- Sound made entirely in code: an engine with gears, sirens, a helicopter, sea, rain, wind, birds, crickets
- Music: every district has its own tune (eight in all), which changes as you cross the city, on foot or in a car.
  There are also four car radio stations, a menu theme and an ending theme. A chase adds a faster beat
- A sound for every action: footsteps on each surface, doors, engine start, handbrake, brakes, bumps, pedestrians,
  police radio and whistles, pickups, payments, menus and more
- A title screen, neon wipes between screens, smooth screen shake, a split-second freeze on hard hits, slow motion
  when a boss goes down
- Automatic saving in the browser: money, missions, stars, upgrades, flamingos, records, statistics, your position,
  your car, the time of day and the weather. Saves from every earlier version are converted automatically, a backup
  copy is kept before an old save is overwritten, and a damaged save falls back to that backup

## Controls
- **On foot:** arrow keys or WASD, Shift to run, E to get into a car
- **In a car:** ↑ gas, ↓ brake and reverse, ← → steer, Space handbrake, Shift nitro, E exit, H horn, R music, T taxi fares
- **General:** P or Esc for pause and the map, M to mute, T to retry a failed mission, R to change the music
- **Phone and tablet:** drag a finger anywhere like a joystick – the car drives where you point.
  Buttons: 🚗 in and out, DRIFT handbrake, 📣 horn, ⚡ nitro. A pedals layout is available in Settings
- **Gamepad:** left stick, RT gas, LT brake, A in and out, B handbrake, LB nitro, X horn, Y action, Start pause

## Settings
Volume for master, music and effects, each on its own slider · graphics quality (Auto adapts to the device; Min is
for very weak phones) · screen shake and flashes · FPS counter · difficulty (Easy, Normal, Hard) · touch layout ·
vibration · fullscreen · erase everything. The game can be paused at any moment with P, Esc, the ⏸ button or Start.

## Files
- `index.html`, `style.css` – structure and styling of the menus and the HUD
- `js/util.js` – shared helpers and settings
- `js/meta.js` – the player profile: trophies and personal bests
- `js/map.js` – city generation, traffic lights, line of sight, road distances
- `js/audio.js` – sound effects, ambience, district music, radio stations
- `js/weather.js` – weather states and transitions
- `js/fx.js` – particle effects
- `js/world.js` – cars, physics, pedestrians, traffic and police
- `js/foes.js` – enemies and bosses, road items, oil and mines, upgrades and nitro
- `js/missions.js` – story missions, stars, side jobs, flamingos, spray shops, the upgrade garage, hospital
- `js/render.js` – drawing: cached ground, shadows, lighting, weather, buildings, radar
- `js/main.js` – input (keyboard, touch, gamepad), interface, the ending screen, saving and the game loop
- `apple-touch-icon.png` – home-screen icon for phones; `og.jpg` – the picture shown when the link is shared
- `backup-before-upgrade/` – a copy of the game as it was before version 2.0 (version 2.1 is the last git commit)
- `hebrew-backup/` – a copy of the earlier Hebrew version

## Putting it online (GitHub Pages, free)
The game is ready for GitHub Pages: every path is relative and there is no build step.
1. On GitHub: Settings → Pages → Source "Deploy from a branch" → branch `main`, folder `/ (root)` → Save.
2. After a minute the game is at `https://yankuper7.github.io/neon-coast/`.

Note: Pages on a free account needs the repository to be public. Share previews use `og.jpg` from that address.
