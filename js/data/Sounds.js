// One entry per sound. To add a sound: drop the file in /audio and add a line here.
//   file      path to the audio file
//   volume    0..1 base volume
//   pitchVar  random pitch spread, 0.1 = +/-10% (keeps repeats from sounding robotic)
//   cooldown  min seconds between plays of this sound (anti-spam)
//   maxVoices max copies playing at once
//   bus       'sfx' | 'ui' | 'music'
const SOUND_DATA = {
    laser:          { file: 'audio/laser.wav',              volume: 0.40, pitchVar: 0.15, cooldown: 0.05, maxVoices: 16, bus: 'sfx' },
    planet_capture: { file: 'audio/planetCaptured.wav',     volume: 0.25, pitchVar: 0.00, cooldown: 0.00, maxVoices: 4,  bus: 'sfx' },
    planet_lost:    { file: 'audio/planetLost.wav',         volume: 0.25, pitchVar: 0.00, cooldown: 0.00, maxVoices: 4,  bus: 'sfx' },
    victory:        { file: 'audio/victory.wav',            volume: 0.30, pitchVar: 0.00, cooldown: 0.00, maxVoices: 1,  bus: 'sfx' },
    defeat:         { file: 'audio/defeat.wav',             volume: 0.30, pitchVar: 0.00, cooldown: 0.00, maxVoices: 1,  bus: 'sfx' },
    ui_hover:       { file: 'audio/mouseHover.wav',         volume: 0.05, pitchVar: 0.00, cooldown: 0.00, maxVoices: 16, bus: 'ui'  },
    ui_click:       { file: 'audio/mouseClick.wav',         volume: 0.25, pitchVar: 0.00, cooldown: 0.00, maxVoices: 2,  bus: 'ui'  },
    planet_upgrade: { file: 'audio/planetLvlUp.wav',        volume: 0.50, pitchVar: 0.15, cooldown: 0.00, maxVoices: 4,  bus: 'sfx' },
    ship_explosion: { file: 'audio/explosion.wav',          volume: 0.05, pitchVar: 0.15, cooldown: 0.00, maxVoices: 16, bus: 'sfx' },
    rank_up:        { file: '',                             volume: 0.40, pitchVar: 0.00, cooldown: 0.00, maxVoices: 1,  bus: 'sfx' },
    type_tick:      { file: 'audio/typewriterClick.wav',    volume: 0.50, pitchVar: 0.15, cooldown: 0.05, maxVoices: 4,  bus: 'ui'  },
    xp_tick:        { file: 'audio/numberRoll.wav',         volume: 0.50, pitchVar: 0.00, cooldown: 0.05, maxVoices: 4,  bus: 'ui'  },
    achievement:    { file: '',                             volume: 0.30, pitchVar: 0.00, cooldown: 0.00, maxVoices: 4,  bus: 'ui'  }
};