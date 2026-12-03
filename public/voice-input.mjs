export function wakeCommand(text){const match=String(text).match(/[胖庞][\s，,]*[鲸金精京景井晶睛惊经静靖婧][\s，,]*[娘良梁酿年]/);return match?{command:text.slice(match.index+match[0].length).replace(/^[，。！？、\s]+/,'')}:null;}
export function hasSpeechText(text){return /[\p{L}\p{N}]/u.test(String(text));}
export class EnergyGate{
 constructor(){this.noise=.001;this.threshold=.0035;}
 accept(rms){this.threshold=Math.min(.018,Math.max(.0035,this.noise*3.5));const voiced=rms>this.threshold;if(!voiced)this.noise=this.noise*.98+rms*.02;return voiced;}
}
// Scan short calls promptly, including just after their final syllable.
export class WakeWindow{
 constructor(rate){this.rate=rate;this.frames=[];this.flags=[];this.samples=0;this.voicedSamples=0;this.lastScan=-Infinity;this.lastVoice=-Infinity;}
 push(frame,now,voiced){this.frames.push(frame);this.flags.push(voiced);this.samples+=frame.length;if(voiced){this.lastVoice=now;this.voicedSamples+=frame.length;}while(this.samples>this.rate*3&&this.frames.length>1){const old=this.frames.shift();this.samples-=old.length;if(this.flags.shift())this.voicedSamples-=old.length;}}
 next(now){if(now-this.lastVoice>1200||this.samples<this.rate*.65||this.voicedSamples<this.rate*.08||now-this.lastScan<450)return null;this.lastScan=now;return this.frames.slice();}
 clear(){this.frames=[];this.flags=[];this.samples=0;this.voicedSamples=0;this.lastScan=-Infinity;this.lastVoice=-Infinity;}
}
const FOLLOW_UP_MS = 5000;

export class WakeConversation {
  constructor() {
    this.awakeUntil = 0;
    this.holds = new Set();
  }

  isAwake(now = Date.now()) {
    return now < this.awakeUntil;
  }

  reset() {
    this.awakeUntil = 0;
  }

  hold(reason, active, now = Date.now()) {
    if (active) {
      this.holds.add(reason);
      if (this.isAwake(now)) this.awakeUntil = Infinity;
      return;
    }
    if (this.holds.delete(reason) && !this.holds.size && this.awakeUntil === Infinity) {
      this.awakeUntil = now + FOLLOW_UP_MS;
    }
  }

  accept(text, { wakeOnly = false, wakeAcknowledged = false, startedAwake = false, now = Date.now() } = {}) {
    if (!hasSpeechText(text)) return { type: 'ignore' };
    const wake = wakeCommand(text);
    if (wakeOnly && !wake) return { type: 'ignore' };
    if (!wake && !startedAwake && !this.isAwake(now)) return { type: 'ignore' };

    this.awakeUntil = this.holds.size ? Infinity : now + FOLLOW_UP_MS;
    if (wakeOnly) return { type: 'wake', acknowledge: true };
    return {
      type: 'utterance',
      command: wake ? wake.command : text,
      acknowledge: !!wake && !wakeAcknowledged,
    };
  }
}
