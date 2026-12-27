/*------------------------------------------------------------------------------


audio.js - v3.15

Copyright 2024 Alec Dee - MIT license - SPDX: MIT
2dee.net - akdee144@gmail.com


--------------------------------------------------------------------------------
Notes


Having a good beat is better than having good instruments.


--------------------------------------------------------------------------------
History


1.07
     Changed Sound.add(offset) to add(time).
1.08
     Added Audio.update() to resume after user interaction.
2.00
     Added Audio.sequencer() to make scripting music easier.
     Premade sounds now use randomized phases to reduce aliasing.
2.01
     Changed sequencer to use piano / scientific pitch notation.
2.02
     Cleaned up Biquad.calccoefs() and sequencer parser.
2.03
     Improved the sequencer notation.
     Added default notes to instruments to make it easier to start scripting.
     Changed flat note notation from abc to AbBbCb etc.
     Added line numbers to errors.
2.04
     Simplified parsenum and parsenote.
     Attempted to extend sequencer to edit waveforms for sound effects, but it
     was too slow and inflexible.
     Retuned hi-hat, kick drum, and snare drum.
3.00
     Created Audio.SFX to script and run node-based sound effects. Comes with
     expressions, oscillators, delays, and filters. Multiple inputs can be
     combined with reverse polish notation.
     Remade all sound effects and most instruments as SFX scripts.
     Audio now tracks if browser audio is suspended (like in new tabs) and
     resumes audio.
3.01
     Sound instances now stop and start properly by recreating the audio node.
     Browser audio now gets muted and unmuted properly.
     Cleaned up SFX.parse() error reporting.
3.04
     Cleaned up duplicate variables.
3.05
     Updating master volume will update all playing instances.
3.07
     Added the floor _ operator to SFX.
     Fixed a bug in the linked list of queued sounds.
3.08
     Switched to using modules.
3.10
     Removed music sequencer since it wasn't being used.
     Moved instruments to sound effect library.
3.11
     Simplified tosound().
     Removed trimming functions.
     Added sound looping.
3.12
     Moved SFX consts to global.
3.13
     Cleaned up up variable declarations.
3.14
     Simplified sound effect generation and removed 10kb. Removed compiling
     effects because it's too difficult to manage.
     Biquad coefficient equations are now half the size. Added test vectors
     and corrected the gain calculation for peaking and shelf filters.
     get() no longer wraps around.
     Simplified WAV data writing.
3.15
     Added @ operator to get value of a node at a particular time.
     Improved guitar string sound effect.


--------------------------------------------------------------------------------
TODO


Keep under 50kb, minus header.

Add FIR filters. Replace biquad?

Replace xylophone function with script.

fromwav()
	Simplify wav loading.


*/
/* npx eslint audio.js -c ../../standards/eslint.js */


//---------------------------------------------------------------------------------
// Audio - v3.15


class AudioSound {

	constructor(freq=44100,len=0) {
		// accepts len/path and frequency
		this.audio=Audio.initdef();
		this.freq=freq;
		this.loopstart=Infinity;
		this.loopend=0;
		this.looptime=Infinity;
		this.queue=null;
		let type=typeof len;
		if (type==="number") {
			this.resizelen(len);
		} else if (type==="string") {
			this.loadfile(len);
		} else {
			this.resizelen(0);
		}
	}


	get(i) {
		let len=this.len-1;
		let i0=~~i,i1=i0<len?i0+1:len;
		if (!(i>=0 && i<=len && i0<=len)) {return 0;}
		let data=this.data,f=i-i0;
		return data[i0]*(1-f)+data[i1]*f;
	}


	copy() {return this.slicelen();}


	slicelen(start=0,len=Infinity) {
		start=Math.floor(start);
		if (start<0) {
			len+=start;
			start=0;
		}
		if (start>this.len) {start=this.len;}
		if (len>this.len-start) {len=this.len-start;}
		len=Math.floor(len);
		let newsnd=new AudioSound(this.freq,len);
		let newdata=newsnd.data;
		let data=this.data;
		for (let i=0;i<len;i++) {newdata[i]=data[start+i];}
		return newsnd;
	}


	slicetime(start=0,len=Infinity) {
		return this.slicelen(start*this.freq,len*this.freq);
	}


	resizelen(len) {
		// Over-allocate in case we keep modifying the sound.
		len=len>0?len>>>0:0;
		this.loaded=true;
		let olddata=this.data;
		let oldlen=olddata?olddata.length:-1;
		let newlen=(len>oldlen || 3*len<oldlen)?len*2:oldlen;
		let data=this.data;
		if (newlen!==oldlen) {
			if (newlen>0) {
				this.ctxbuf=this.audio.ctx.createBuffer(1,newlen,this.freq);
				data=this.ctxbuf.getChannelData(0);
			} else {
				this.ctxbuf=null;
				data=new Float32Array(0);
			}
			let copylen=oldlen<newlen?oldlen:newlen;
			for (let i=0;i<copylen;i++) {data[i]=olddata[i];}
		}
		let clearlen=this.len<newlen?this.len:newlen;
		this.data=data;
		for (let i=len;i<clearlen;i++) {data[i]=0;}
		this.len=len;
		this.time=len/this.freq;
		this.looptime=this.loopstart<this.time?Infinity:this.time;
		return this;
	}


	resizetime(time) {return this.resizelen(Math.round(time*this.freq));}


	loadfile(path) {
		// Load and replace the sound with a WAV file.
		this.resizelen(0);
		this.loaded=false;
		let req=new XMLHttpRequest();
		req.open("GET",path,true);
		req.responseType="arraybuffer";
		req.onload=(()=>{
			if (req.response) {
				let data=new Uint8Array(req.response);
				this.fromwav(data);
			}
		});
		req.send(null);
	}


	savefile(name) {
		// Save the sound to a WAV file.
		let blob=new Blob([this.towav()]);
		let link=document.createElement("a");
		link.href=window.URL.createObjectURL(blob);
		link.download=name;
		link.click();
	}


	fromwav(data,dataidx=0) {
		// Load a sound from WAV data. Can handle PCM or floating point samples.
		// Converts multi-channel to mono-channel.
		this.loaded=true;
		// Helper functions.
		function read32(i) {
			i+=dataidx;
			return ((data[i+3]<<24)|(data[i+2]<<16)|(data[i+1]<<8)|data[i])>>>0;
		}
		function read16(i) {
			i+=dataidx;
			return ((data[i+1]<<8)|data[i])>>>0;
		}
		let convu8 =new Uint8Array([1,0,0,0,0,0,0,0]);
		let convf32=new Float32Array(convu8.buffer,0);
		let convf64=new Float64Array(convu8.buffer);
		let little =(new Uint32Array(convu8.buffer))[0]===1;
		function readf32(i) {
			for (let j=0;j<4;j++) {convu8[j]=data[dataidx+i+(little?j:(3-j))];}
			return convf32[0];
		}
		function readf64(i) {
			for (let j=0;j<8;j++) {convu8[j]=data[dataidx+i+(little?j:(7-j))];}
			return convf64[0];
		}
		// Check RIFF and WAVE signatures.
		if (data.length<44 || read32(0)!==0x46464952 || read32(8)!==0x45564157) {
			return this;
		}
		let filelen=read32(4)+8;
		if (filelen>data.length) {filelen=data.length;}
		// Find the format and data blocks.
		let fmtidx=-1,fmtlen=-1;
		let datidx=-1,datlen=-1;
		for (let i=12;i+8<=filelen;) {
			let blockid=read32(i);
			let blocklen=read32(i+4)+8;
			if (blocklen<=0) {
				throw "corrupt block";
			} else if (blockid===0x20746d66) {
				fmtidx=i;
				fmtlen=blocklen;
			} else if (blockid===0x61746164) {
				datidx=i;
				datlen=blocklen;
			}
			i+=blocklen;
		}
		if (fmtlen<24 || datlen<0) {
			throw "could not find format or data blocks";
		}
		// Read the format block.
		let fmt =read16(fmtidx+ 8);
		let chan=read16(fmtidx+10);
		let freq=read32(fmtidx+12);
		let bits=read16(fmtidx+22);
		// Allow loading of PCM and float data.
		if (!(fmt===1 && bits>=8 && (bits&7)===0) && !(fmt===3 && (bits===32 || bits===64))) {
			return this;
		}
		// Parse the data block.
		let bytes=bits>>>3;
		let samples=Math.floor((datlen-8)/(chan*bytes));
		let channorm=1/chan;
		this.freq=freq;
		this.resizelen(samples);
		let snddata=this.data;
		datidx+=8+dataidx;
		if (fmt===1) {
			let mid=1<<(bits-1),offn=mid*2;
			let normp=1.0/(mid-1),normn=1.0/mid;
			datidx+=bytes-1;
			for (let s=0;s<samples;s++) {
				let nsum=0.0;
				for (let c=0;c<chan;c++) {
					let csum=0;
					for (let b=0;b<bytes;b++) {csum=csum*256+data[datidx-b];}
					nsum+=csum<mid?csum*normp:(csum-offn)*normn;
					datidx+=bytes;
				}
				snddata[s]=nsum*channorm;
			}
		} else {
			for (let s=0;s<samples;s++) {
				let nsum=0.0;
				for (let c=0;c<chan;c++) {
					if (bits===32) {nsum+=readf32(datidx);}
					if (bits===64) {nsum+=readf64(datidx);}
					datidx+=bytes;
				}
				snddata[s]=nsum*channorm;
			}
		}
		return this;
	}


	towav() {
		// Convert the sound to a 32-bit floating point WAV file.
		// Endian agnostic helper functions.
		let convu32=new Uint32Array([0]);
		let convf32=new Float32Array(convu32.buffer,0);
		function writeu32(i,x) {for (let j=0;j<4;j++) {data[i+j]=(x>>>(j*8))&255;}}
		function writeu16(i,x) {for (let j=0;j<2;j++) {data[i+j]=(x>>>(j*8))&255;}}
		function writef32(i,x) {convf32[0]=x;writeu32(i,convu32[0]);}
		// Write RIFF and WAVE signatures.
		let bytes=4,bits=bytes*8,chan=1,fmt=3;
		let freq=Math.round(this.freq);
		let sndlen=this.len,snddata=this.data;
		let data=new Uint8Array(sndlen*bytes*chan+44);
		writeu32( 0,0x46464952);
		writeu32( 4,data.length-8);
		writeu32( 8,0x45564157);
		// Write format block.
		writeu32(12,0x20746d66);
		writeu32(16,16);
		writeu16(20,fmt);
		writeu16(22,chan);
		writeu32(24,freq);
		writeu32(28,freq*bytes*chan);
		writeu16(32,bytes*chan);
		writeu16(34,bits);
		// Write data block.
		writeu32(36,0x61746164);
		writeu32(40,data.length-44);
		for (let s=0;s<sndlen;s++) {
			writef32(44+s*4,snddata[s]);
		}
		return data;
	}


	play(volume,pan,time,freq) {
		return this.audio.play(this,volume,pan,time,freq);
	}


	addindex(snd,dstoff=0,vol=1.0) {
		// Add sound samples to the current sound.
		dstoff=Math.floor(dstoff);
		let srcoff=0,srclen=snd.len;
		if (dstoff<0) {
			srcoff=-dstoff;
			srclen+=dstoff;
		}
		if (srclen<=0) {return this;}
		if (dstoff+srclen>this.len) {
			this.resizelen(dstoff+srclen);
		}
		let dstdata=this.data;
		let srcdata=snd.data;
		// If we're adding the sound to itself, we may need to go back-to-front.
		if (dstoff<srcoff) {
			for (let i=0;i<srclen;i++) {
				dstdata[dstoff++]+=srcdata[srcoff++]*vol;
			}
		} else {
			dstoff+=srclen;
			srcoff+=srclen;
			for (let i=0;i<srclen;i++) {
				dstdata[--dstoff]+=srcdata[--srcoff]*vol;
			}
		}
		return this;
	}


	add(snd,time=0,vol=1.0) {
		return this.addindex(snd,Math.round(time*this.freq),vol);
	}


	setloop(start=0,end) {
		this.loopstart=start;
		this.loopend=end??this.time;
		this.looptime=start<this.time?Infinity:this.time;
	}


	/*calctime(time) {
		// Returns the corrected time if the sound is looped.
		let start=this.loopstart;
		if (time>start) {
			let end=this.loopend;
			time=(time-start)%(end-start);
			time+=time<0?end:start;
			time=time>start?time:start;
			time=time<end?time:end;
		}
		return time;
	}*/


	getvol() {
		let data=this.data,len=data.length;
		let v=0;
		for (let i=0;i<len;i++) {
			let x=Math.abs(data[i]);
			v=v<x?x:v;
		}
		return v;
	}


	scalevol(mul,normalize=false) {
		let data=this.data,len=data.length;
		if (normalize) {
			let norm=this.getvol();
			mul=norm>1e-10?mul/norm:0;
		}
		for (let i=0;i<len;i++) {data[i]*=mul;}
		return this;
	}

}


class AudioInstance {

	// We can only call start/stop once. In order to pause a buffer node, we need to
	// destroy and recreate the node.
	// src -> gain -> pan -> output


	constructor(snd,vol=1,pan=0,time=0) {
		let audio=snd.audio;
		// Audio player link
		this.audio  =audio;
		this.audprev=null;
		let next=audio.queue;
		this.audnext=next;
		if (next!==null) {next.audprev=this;}
		audio.queue =this;
		// Sound link
		this.snd    =snd;
		this.sndprev=null;
		next=snd.queue;
		this.sndnext=next;
		if (next!==null) {next.sndprev=this;}
		snd.queue   =this;
		// Misc
		this.time   =time;
		this.volume =vol;
		this.pan    =pan;
		this.playing=false;
		this.done   =false;
		this.muted  =audio.muted;
		// Nodes
		this.ctxgain=null;
		this.ctxpan=null;
		this.ctxsrc=null;
		this.start();
	}


	remove() {
		this.stop();
		if (this.done) {return;}
		this.done=true;
		let audio=this.snd.audio;
		let audprev=this.audprev;
		let audnext=this.audnext;
		if (audprev===null) {
			audio.queue=audnext;
		} else {
			audprev.audnext=audnext;
			this.audprev=null;
		}
		if (audnext!==null) {
			audnext.audprev=audprev;
			this.audnext=null;
		}
		let sndprev=this.sndprev;
		let sndnext=this.sndnext;
		if (sndprev===null) {
			this.snd.queue=sndnext;
		} else {
			sndprev.sndnext=sndnext;
			this.sndprev=null;
		}
		if (sndnext!==null) {
			sndnext.sndprev=sndprev;
			this.sndnext=null;
		}
	}


	stop() {
		// Disconnect and record our time.
		if (this.done || !this.playing) {return;}
		this.playing=false;
		this.muted=this.audio.muted;
		let src=this.ctxsrc;
		if (src) {
			src.onended=undefined;
			try {src.stop();} catch {}
			src.disconnect();
			this.ctxsrc=null;
			this.ctxgain.disconnect();
			this.ctxgain=null;
			this.ctxpan.disconnect();
			this.ctxpan=null;
		}
		this.time+=performance.now()*0.001;
	}


	start() {
		// Audio nodes can't restart, so recreate the node.
		if (this.done || this.playing) {return;}
		this.muted=this.audio.muted;
		let snd=this.snd;
		let time=this.time;
		let rem=snd.looptime-time;
		if (rem<=0) {
			this.remove();
			return;
		}
		this.playing=true;
		if (!this.muted) {
			let ctx=this.audio.ctx;
			this.ctxpan=ctx.createStereoPanner();
			this.ctxpan.connect(ctx.destination);
			this.ctxgain=ctx.createGain();
			this.ctxgain.connect(this.ctxpan);
			this.setvolume();
			this.setpan();
			let src=ctx.createBufferSource();
			let st=this;
			src.onended=function(){st.remove();};
			src.buffer=snd.ctxbuf;
			src.connect(this.ctxgain);
			if (rem<Infinity) {
				src.start(0,time,rem);
			} else {
				// loop the sound
				src.loopStart=snd.loopstart;
				src.loopEnd=snd.loopend;
				src.loop=true;
				src.start(0,time);
			}
			this.ctxsrc=src;
		}
		this.time-=performance.now()*0.001;
	}


	setvolume(vol) {
		vol=isNaN(vol)?this.volume:vol;
		this.volume=vol;
		if (this.ctxgain) {
			vol*=this.audio.volume;
			this.ctxgain.gain.value=vol;
		}
	}


	setpan(pan) {
		// -1: 100% left channel
		//  0: 100% both channels
		// +1: 100% right channel
		if (pan<-1) {pan=-1;}
		else if (pan>1) {pan=1;}
		else if (isNaN(pan)) {pan=this.pan;}
		this.pan=pan;
		if (this.ctxpan) {
			this.ctxpan.pan.value=pan;
		}
	}


	gettime() {
		return this.time+(this.playing?performance.now()*0.001:0);
	}

}


const CON=0,VAR=1,OP=2,UNARY=OP+3;
const EXP=0,ENV=1,SQR=2,PLS=3,TRI=4,SAW=5,SIN=6,NOI=7,DEL=8;
const LPF=9,HPF=10,BPF=11,NPF=12,APF=13,PKF=14,LSF=15,HSF=16;


export class Audio {

	static Sound=AudioSound;
	static Instance=AudioInstance;
	// The default context s for audio functions.
	static def=null;


	constructor(mute=0,volume=1,autoupdate=true,freq=44100) {
		this.freq=freq;
		this.queue=null;
		this.volume=volume;
		let ctx=new AudioContext({latencyHint:"interactive",sampleRate:freq});
		this.ctx=ctx;
		// 2 = Audio mute, 1 = browser mute
		this.muted=mute?2:0;
		this.mutefunc=function(){ctx.resume();};
		if (!Audio.def) {Audio.initdef(this);}
		let state=this;
		if (autoupdate) {
			function update() {if (state.update()) {requestAnimationFrame(update);}}
			update();
		}
	}


	static initdef(def) {
		if (!def) {def=Audio.def;}
		if (!def) {def=new Audio();}
		Audio.def=def;
		return def;
	}


	setvolume(vol) {
		// Update the volume of all instances.
		if (this.volume===vol) {return;}
		this.volume=vol;
		let inst=this.queue;
		while (inst!==null) {
			inst.setvolume();
			inst=inst.audnext;
		}
	}


	play(snd,volume,pan,time) {
		return new AudioInstance(snd,volume,pan,time);
	}


	mute(val) {
		if (val!==undefined) {this.muted=(val?2:0)|(this.muted&1);}
		return (this.muted&2)?true:false;
	}


	update() {
		// Audio is silenced until a sound is played after user interaction.
		// https://html.spec.whatwg.org/#activation-triggering-input-event
		let muted=(this.muted&2)|(this.ctx.state!=="running");
		if ((muted^this.muted)&1) {
			let events=["keydown","mousedown","pointerdown","pointerup","touchend"];
			for (let evt of events) {
				if (muted&1) {document.addEventListener(evt,this.mutefunc);}
				else {document.removeEventListener(evt,this.mutefunc);}
			}
			this.muted=muted;
		}
		// Track time played while audio is suspended. Restart or remove sounds if needed.
		let inst=this.queue;
		while (inst!==null) {
			let next=inst.audnext;
			if ((muted || inst.muted) && inst.playing) {
				let time=inst.time;
				if (!inst.muted) {
					inst.stop();
					inst.time=time;
					inst.playing=true;
				}
				time+=performance.now()*0.001;
				if (time>inst.snd.looptime || !muted) {
					inst.playing=false;
					inst.time=time;
					inst.start();
				}
			}
			inst=next;
		}
		return true;
	}


	// ----------------------------------------
	// Sound Effect Parser
	//
	// Node names begin with a # symbol. The final node is used as the output.
	// Parameters are single letters, ex: F for frequency.
	// Combine inputs with reverse polish notation. Ex: #X 2 * #Y 3 / -
	//
	// Node Types:
	//
	// EXP
	//      Expression (default type).
	// ENV
	//      Envelope
	//      [A]ttack, [S]ustain, [D]ecay, [R]elease, [I]nput
	// TRI SAW SIN SQR PLS
	//      Oscillators
	//      [F]req, [P]hase, [H]igh, [L]ow, [W]idth
	// NOI
	//      White noise.
	//      [H]igh, [L]ow
	// DEL
	//      Delay filter.
	//      [T]ime, [I]nput
	// LPF HPF BPF NPF APF PKF LSF HSF
	//      Biquad filters: lowpass, highpass, etc. Amplitude is linear gain.
	//      [F]req, [B]andwidth, [A]mplitude, [I]nput
	// #PLAYFREQ
	//      Constant value with the sound frequency, usually 44100hz.
	//
	// Operators:
	//
	// ~  Negative
	// _  Floor
	// |  Absolute value
	// +  Add
	// -  Subtract
	// *  Multiply
	// /  Divide
	// %  Remainder
	// ^  Exponent
	// <  Minimum
	// >  Maximum
	// @  Value at time. Use with delay filter.


	static _calcbiquadcoefs(st,type,rate,bw,amp) {
		let v=type>=PKF?Math.sqrt(amp):amp,ang=2*Math.PI*rate;
		let cs=Math.cos(ang),sn=Math.sin(ang);
		let a=sn*Math.sinh(0.346573590280*bw*ang/sn); // ln(2)/2
		let ac=1,a1=-2*cs;
		let bc=0,b1,b=0;
		if (type===LPF) {
			b1=(1-cs)*v;
			bc=0.5*b1;
		} else if (type===HPF) {
			b1=(-1-cs)*v;
			bc=-0.5*b1;
		} else if (type===BPF) {
			b1=0;
			b=a*v;
		} else if (type===NPF) {
			b1=a1*v;
			bc=v;
		} else if (type===APF) {
			bc=v;b=-a*v;
			b1=a1*v;
		} else if (type===PKF) {
			bc=1;b=a*v;
			b1=a1;a/=v;
		} else if (type<=HSF) {
			let x=v+1,y=v-1,m=-2;
			if (type===LSF) {cs=-cs;m=2;}
			ac=(x-y*cs)  ;a*=2*Math.sqrt(v);
			bc=(x+y*cs)*v;b=a*v;
			b1=(x*cs+y)*m*v;
			a1=(x*cs-y)*m;
		}
		let a0=ac+a,a2=ac-a;
		let b0=bc+b,b2=bc-b;
		st[5]=a1/a0;
		st[6]=a2/a0;
		st[7]=b0/a0;
		st[8]=b1/a0;
		st[9]=b2/a0;
	}


	static _nodeval(node,t,sndfreq) {
		// Get the node value at time t.
		let type=node.type;
		if (type===DEL) {
			// Interpolate the delayed output.
			t*=sndfreq;
			t=t>0?t:0;
			let buf=node.buf;
			let idx=buf.length-1,i=t>>>0,f=t-i;
			if (t<=idx && i<=idx) {
				i=idx-i;
				let n0=i>0?buf[i-1]:0;
				return buf[i]*(1-f)+n0*f;
			}
			return 0;
		}
		throw `invalid @ target ${node.type}`;
	}


	static SFX(script,sndtime=10,sndsilence=0.1,sndfreq=44100) {
		// Node type definitions.
		let oscstate=[100,0,NaN,NaN,0.5],filstate=[100,1,1,0,1];
		let typearr=[
			{str:"exp",id:EXP,param:""     ,state:[]},
			{str:"env",id:ENV,param:"asdri",state:[0,0,0,0,1]},
			{str:"tri",id:TRI,param:"fphl" ,state:oscstate},
			{str:"pls",id:PLS,param:"fphlw",state:oscstate},
			{str:"saw",id:SAW,param:"fphl" ,state:oscstate},
			{str:"sin",id:SIN,param:"fphl" ,state:oscstate},
			{str:"sqr",id:SQR,param:"fphl" ,state:oscstate},
			{str:"noi",id:NOI,param:"hl"   ,state:[NaN,NaN]},
			{str:"del",id:DEL,param:"ti "  ,state:[]},
			{str:"lpf",id:LPF,param:"fbai" ,state:filstate},
			{str:"hpf",id:HPF,param:"fbai" ,state:filstate},
			{str:"bpf",id:BPF,param:"fbai" ,state:filstate},
			{str:"npf",id:NPF,param:"fbai" ,state:filstate},
			{str:"apf",id:APF,param:"fbai" ,state:filstate},
			{str:"pkf",id:PKF,param:"fbai" ,state:filstate},
			{str:"lsf",id:LSF,param:"fbai" ,state:filstate},
			{str:"hsf",id:HSF,param:"fbai" ,state:filstate}
		];
		let special=(new Array(128)).fill(0);
		for (let i=0;i<12;i++) {special["~_|+-*%/^<>@".charCodeAt(i)]=OP+i;}
		// Hash the string to vary our noise.
		let hash=1;
		function addhash(val) {
			hash+=val;
			return Math.imul(hash^(hash>>>17),0x7eccc553)>>>0;
		}
		let defines=`#PLAYFREQ: ${sndfreq}\n`;
		let deflen=defines.length;
		script=defines+script;
		// Sanitize the script from whitespace and comments.
		let scriptlen=script.length;
		let sanchr=(new Array(scriptlen*2+1)).fill(0);
		let sanmap=(new Array(scriptlen*2+1)).fill(-1);
		let sanlen=0,eoc=0,next=scriptlen;
		for (let i=0;i<scriptlen;i++) {
			let c=script.charCodeAt(i);
			if (eoc) {eoc=c===eoc?0:eoc;}
			else if (c===34) {eoc=34;} // ""
			else if (c===39) {eoc=10;} // '\n
			else if (c>32) {
				// pad if not :
				if (c!==58) {sanlen+=next<i;next=i+1;}
				sanmap[sanlen]=i;
				sanchr[sanlen++]=(c>64 && c<91)?c+32:c;
			}
			addhash(c);
		}
		function error(msg,s0) {
			let i0=sanmap[s0],i1=i0;
			for (let i=s0;i<sanlen && sanchr[i];i++) {i1=sanmap[i];}
			let line=1,start=0;
			for (let i=0;i<i0;i++) {if (script.charCodeAt(i)===10) {line++;start=i+1;}}
			let text="",high="";
			let j0=i0-16;j0=j0>start?j0:start;
			let j1=i1+16;j1=j1<scriptlen?j1:scriptlen;
			for (let i=j0;i<j1;i++) {
				let c=script.charCodeAt(i);
				if (i>i1 && c===10) {break;}
				text+=c<32?" ":script[i];
				high+=(i>=i0 && i<=i1)?"^":" ";
			}
			throw `Error: ${msg}\nLine : ${line}\nText : ${text}\n       ${high}`;
		}
		const getval=Audio._nodeval;
		// Parse the sanitized script.
		let nodearr=[],nodes=0;
		let node=null,param=0;
		let s1=-1,height,maxstack=0;
		while (++s1<sanlen) {
			if (deflen===s1) {node=null;}
			let s0=s1++,c=sanchr[s0];
			while (sanchr[s1]) {s1++;}
			let len=s1-s0;
			let spec=(len===1 && c<128)?special[c]:0;
			let val=null,valtype=-1;
			if (param<0) {
				// Node type. If we can't identify it, default to EXP.
				let type;s1=s0-1;
				for (let id=typearr.length-1;id>=0;id--) {
					type=typearr[id];
					let ts=type.str,i=0,l=ts.length;
					while (i<l && sanchr[s0+i]===ts.charCodeAt(i)) {i++;}
					if (i===l && i===len) {s1=s0+len;break;}
				}
				node.type=type.id;
				param=height=0;
				for (let i=97;i<123;i++) {special[i]=0;}
				let p=type.param;
				for (let i=0;i<p.length;i++) {special[p.charCodeAt(i)]=-i-1;}
			} else if (c===35) {
				// Node definition or declaration.
				let i=0,n;
				for (;i<nodes;i++) {
					n=nodearr[i];
					let d,j=s0,k=n.ref;
					do {c=sanchr[++j];d=sanchr[++k];} while (c && c===d);
					if ((!c || c===58) && (!d || d===58)) {break;}
				}
				if (i>=nodes) {
					n={
						type:0,
						value:0,
						inputs:5,
						input:(new Array(5)).fill(null),
						state:(new Array(12)).fill(0),
						buf:[],
						ref:s0,
						iscon:1
					};
					nodearr.push(n);
					nodes++;
				}
				if (sanchr[s1-1]===58) {
					param=-1;
					node=n;
					if (!n.iscon--) {error("Node already defined",s0);}
					n.ref=s0;
					// Sort by definition order.
					while (i+1<nodes) {nodearr[i]=nodearr[i+1];i++;}
					nodearr[i]=n;
				} else {
					val=n;
					valtype=VAR;
				}
			} else if (spec<0) {
				// Parameter
				param=-spec-1;
				height=0;
			} else if (spec>0) {
				// Operator
				valtype=spec;
				height-=valtype>=UNARY;
			} else if (node!==null) {
				// Parse numbers in format: [+-]\d*(\.\d*)?
				let neg=c,d=1;
				let num=0,den=1;
				if (c===45 || c===43) {s0++;}
				while ((c=sanchr[s0]-48)>=0 && c<=9) {d=0;s0++;num=num*10+c;}
				if (c===-2) {s0++;}
				while ((c=sanchr[s0]-48)>=0 && c<=9) {d=0;s0++;den/=10;num+=c*den;}
				if (s0<s1 || d) {error("Unexpected token",s0);}
				val=neg===45?-num:num;
				valtype=CON;
			}
			if (node===null) {error("First token not node declaration",0);}
			// Add a value or operator to the input stack.
			if (valtype>=0) {
				if (!height) {node.input[param]=[];}
				let p=node.input[param];
				p.push(valtype);
				if (valtype<OP) {p.push(val);height++;}
				if (height<1) {error("Too many operators",s0);}
				maxstack=maxstack>height?maxstack:height;
			}
		}
		// Finish setting up node states.
		for (node of nodearr) {
			if (node.iscon) {error("Undefined node",node.ref);}
			let type=node.type;
			let s=node.state,ts=typearr[type].state;
			let inp=node.input;
			for (let j=0;j<ts.length;j++) {s[j]=ts[j];}
			if (type>=SQR && type<=NOI) {
				let h=type===NOI?0:2,l=h+1;
				if (inp[h]===null && inp[l]===null) {s[h]=1;s[l]=-1;}
			}
			if (type===NOI) {
				s[2]=addhash(node.ref);
				s[3]=addhash(1)|1;
			} else if (type===ENV && inp[3]!==null) {
				if (inp[2]!==null) {error("Decay and release can't be defined",node.ref);}
				inp[2]=inp[3];inp[3]=null;s[3]=1;
			}
		}
		let vheap=new Array(maxstack);
		let nheap=new Array(maxstack);
		// Cap the sound effect length.
		let m=sndtime*sndfreq;let maxlen=m>0?(m<0x3fffffff?~~m:0x3fffffff):0;
		m= sndsilence*sndfreq;let sillen=(m>0 && m<maxlen)?~~m:maxlen;
		let snd=new AudioSound(sndfreq,0);
		let sndlen=0,sndstop=maxlen,silpos=0;
		let data,note=0,silthres=1e-5;
		// Fill until max time or silence.
		for (let sndidx=0;sndidx<sndstop;sndidx++) {
			// Generate the next note.
			let nidx=0;
			for (let ni=0;ni<nodes;ni++) {
				node=nodearr[ni];
				// Process polish-notation input stack for each parameter.
				// Remove inputs that turn out to be constant expressions.
				let inarr=node.input,s=node.state;
				let inputs=node.inputs,sidx=inputs;
				for (let i=0;i<inputs;i++) {
					let oparr=inarr[i];
					if (oparr===null) {continue;}
					sidx=sidx<i?sidx:i;
					let oplen=oparr.length,h=0,iscon=1;
					let v=0,n=null;
					for (let j=0;j<oplen;) {
						let op=oparr[j++];
						if (op<OP) {
							// New constant or node value.
							nheap[h  ]=n;
							vheap[h++]=v;
							let x=oparr[j++];
							if (op===CON) {v=x;n=null;}
							else {n=x;v=n.value;iscon&=n.iscon;}
						} else if (op<UNARY) {
							if      (op===2) {v=-v;}
							else if (op===3) {v=Math.floor(v);}
							else if (op===4) {v=Math.abs(v);}
						} else {
							// Binary
							let x=v;
							n=nheap[--h];
							v=vheap[  h];
							if      (op=== 5) {v+=x;}
							else if (op=== 6) {v-=x;}
							else if (op=== 7) {v*=x;}
							else if (op=== 8) {v%=x;}
							else if (op=== 9) {v/=x;}
							else if (op===10) {v=Math.pow(v,x);}
							else if (op===11) {v=v<x?v:x;}
							else if (op===12) {v=v>x?v:x;}
							else if (op===13) {v=getval(n,x,sndfreq);}
						}
					}
					if (iscon) {inarr[i]=null;}
					while (h) {v+=vheap[--h];}
					s[i]=v;
				}
				let type=node.type,iscon=0;
				if (type===EXP) {
					note=s[0];
					iscon=sidx>=inputs;
				} else if (type===ENV) {
					// Attack, Sustain, Release
					// Want: e^decay=eps, a+b*e^(decay*0)=1, a+b*e^(decay*1)=0
					// eps=0.01, decay=ln(eps), b=1/(1-eps), a=1-b
					const decay=-4.605170186,b=1.010101010,a=-0.010101010;
					let atk=s[0]>0?s[0]:0,sus=atk+(s[1]>0?s[1]:0);
					let r  =s[2]>0?s[2]:0,rel=sus+r,exp=s[3],t=s[5];
					note=s[4];
					s[5]=t+1/sndfreq;
					if      (t>=rel) {note=0;iscon=sidx>2;}
					else if (t> sus) {t=(t-sus)/r;note*=exp?a+b*Math.exp(decay*t):(1-t);}
					else if (t< atk) {note*=t/atk;}
				} else if (type<=SIN) {
					// Oscillators
					let freq=s[0],phase=s[1],hi=s[2],lo=s[3],acc=s[5];
					let u=acc+phase;u-=Math.floor(u);
					acc+=freq/sndfreq;s[5]=acc-Math.floor(acc);
					if      (type===SQR) {u=u> 0.5?1:0;}
					else if (type===PLS) {u=u>s[4]?1:0;}
					else if (type===TRI) {u=(u>0.5?1-u:u)*2;}
					else if (type===SIN) {u=(Math.sin(u*6.283185307)+1)*0.5;}
					lo=lo===lo?lo:-hi;
					hi=hi===hi?hi:-lo;
					note=(1-u)*lo+u*hi;
				} else if (type===NOI) {
					// Noise
					let hi=s[0],lo=s[1],val=s[2],inc=s[3];
					s[2]=(val+inc)>>>0;
					val+=val<<16;val^=val>>>12;
					val+=val<< 2;val^=val>>>11;
					val+=val<< 3;val^=val>>>10;
					val+=val<< 5;val^=val>>> 8;
					val+=val<<14;val^=val>>>11;
					lo=lo===lo?lo:-hi;
					hi=hi===hi?hi:-lo;
					note=((val>>>0)/4294967295)*(hi-lo)+lo;
				} else if (type===DEL) {
					// Delay Filter
					node.buf.push(s[1]);
					note=getval(node,s[0],sndfreq);
				} else if (type<=HSF) {
					// Biquad Filter
					// If inputs become constant, process the coefs once more.
					if (sidx<3 || s[4]) {Audio._calcbiquadcoefs(s,type,s[0]/sndfreq,s[1],s[2]);}
					s[4]=sidx<3?1:0;
					// Process the input. Direct form 2 transposed.
					let x=s[3];
					note =s[7]*x+s[10];
					s[10]=s[8]*x-s[ 5]*note+s[11];
					s[11]=s[9]*x-s[ 6]*note;
				}
				note=note===note?note:0;
				node.value=note;
				// Remove constant nodes
				if (iscon) {node.iscon=1;nidx=ni+1<nodes?nidx:0;}
				else {nodearr[nidx++]=node;}
			}
			nodes=nidx;
			// Add the note and mark silence if needed.
			if (note<=-silthres || note>=silthres) {
				let stop=sndidx+sillen;
				sndstop=stop<maxlen?stop:maxlen;
				silpos=sndidx+1;
			}
			if (sndidx>=sndlen) {
				snd.resizelen(sndidx+1);
				data=snd.data;
				sndlen=data.length;
			}
			data[sndidx]=note;
		}
		snd.resizelen(silpos);
		return snd;
	}


	// ----------------------------------------
	// Default Sounds


	static sfxlib={
		// Misc
		"explosion1":"#vol: 5 #freq: 300 #time: 2 #u: #freq #freq 1000 + / #noi: NOI #lpf: LPF F #freq B 1 A 1 #u - I #noi #bpf: BPF F #freq B 2 A #u I #noi #del: DEL T 0.15 #u * 0.75 + I 0.5 #u * 0.9 - #sig * #sig: #del #lpf #bpf #out: ENV A 0.01 R #time 0.01 - I #sig #vol *",
		"explosion2":"#vol: 9 #freq: 100 #time: 2 #u: #freq #freq 1000 + / #noi: NOI #lpf: LPF F #freq B 1 A 1 #u - I #noi #bpf: BPF F #freq B 2 A #u I #noi #del: DEL T 0.15 #u * 0.75 + I 0.5 #u * 0.9 - #sig * #sig: #del #lpf #bpf #out: ENV A 0.01 R #time 0.01 - I #sig #vol *",
		"gunshot1":"#vol: 5 #freq: 500 #time: .25 #u: #freq #freq 1000 + / #noi: NOI #lpf: LPF F #freq B 1 A 1 #u - I #noi #bpf: BPF F #freq B 2 A #u I #noi #del: DEL T 0.15 #u * 0.75 + I 0.5 #u * 0.9 - #sig * #sig: #del #lpf #bpf #out: ENV A 0.01 R #time 0.01 - I #sig #vol *",
		"gunshot2":"#vol: 1 #freq: 1000 #time: .25 #u: #freq #freq 1000 + / #noi: NOI #lpf: LPF F #freq B 1 A 1 #u - I #noi #bpf: BPF F #freq B 2 A #u I #noi #del: DEL T 0.15 #u * 0.75 + I 0.5 #u * 0.9 - #sig * #sig: #del #lpf #bpf #out: ENV A 0.01 R #time 0.01 - I #sig #vol *",
		"missile1":"#noi1: NOI H 1000 #noi2: #noi1 1 < -1 > #freq: TRI F 20 H 1000 L 100 #sigl: LPF F #freq I #noi2 B 1 #sigb: BPF F #freq I #noi2 B 2 #out: ENV A .015 R .985 I #sigl #sigb",
		"electricity":"#freq: 159 #saw0: SAW F #freq #saw1: SAW F #freq 1.002 * #sig: LPF F 3000 I #saw0 #saw1 + 0.5 < -0.5 > #out: ENV S 2 I #sig",
		"laser":"#vol: 1 #freq: 10000 #time: .25 #t: SAW F 1 #time / L 0 H #time #del1: DEL T #t .01 * I #sig -.35 * #del2: DEL T #t .10 * I #sig -.28 * #del3: DEL T #t .20 * I #sig -.21 * #del4: DEL T #t .60 * I #sig -.13 * #osc: SIN F #freq H 0.7 #sig: #osc #del1 #del2 #del3 #del4 #out: ENV A 0.01 R #time .01 - I #sig #vol *",
		"thud":"#vol: 10 #freq: 80 #time: .2 #noi: NOI #bpf1: BPF F #freq B 2 I #noi #bpf2: BPF F #freq B 2 I #bpf1 #sig: #bpf2 #del #del: DEL T 0.003 I #bpf2 0.9 * #out: ENV R #time I #sig #vol *",
		"marble":"#vol: .05 #freq: 7000 #time: .02 #noi: NOI #bpf1: BPF F #freq B 2 I #noi #bpf2: BPF F #freq B 2 I #bpf1 #sig: #bpf2 #del #del: DEL T 0.003 I #bpf2 0.9 * #out: ENV R #time I #sig #vol *",
		// UI
		"uiinc":"#vol: .05 #freq: 1500 #time: 0.1 #osc1: NOI H .4 #osc2: TRI F #freq #bpf: BPF F #freq B .0012 #freq * I #osc1 #osc2 #out: ENV A .01 S #time .01 - .5 * R #time .01 - .5 * I #bpf #vol *",
		"uidec":"#vol: .05 #freq: 1000 #time: 0.1 #osc1: NOI H .4 #osc2: TRI F #freq #bpf: BPF F #freq B .0012 #freq * I #osc1 #osc2 #out: ENV A .01 S #time .01 - .5 * R #time .01 - .5 * I #bpf #vol *",
		"uiconf":"#vol: .05 #freq: 4000 #time: 1.0 #osc1: NOI H .4 #osc2: TRI F #freq #bpf: BPF F #freq B .0012 #freq * I #osc1 #osc2 #out: ENV A .01 R #time .01 - I #bpf #vol *",
		"uierr":"#vol: .1 #freq: 400 #time: 0.5 #osc1: NOI H .4 #osc2: TRI F #freq #bpf: BPF F #freq B .0012 #freq * I #osc1 #osc2 #out: ENV A .01 R #time .01 - I #bpf #vol *",
		"uiclick":"#vol: .1 #freq: 180 #time: 0.1 #osc1: NOI H .4 #osc2: TRI F #freq #bpf: BPF F #freq B .0012 #freq * I #osc1 #osc2 #out: ENV A .01 R #time .01 - I #bpf #vol *",
		// String
		"string":"#vol: 0.2 #freq: 100 #time: 5 #samp: 0.1 #pick: 0.15 #rate: 0.5 #freq / 1.174 #PLAYFREQ / - #dec : 2 -600000 #rate * #time #PLAYFREQ * / ^ #e0: #pick #rate * #e1: #rate #e0 - #noi : NOI H 1.4 L 0.9 #excp: ENV A #e0 D #e1 I #noi #excn: ENV A #e1 D #e0 I #noi #p0: #p1 #p1: #delp #n0: #n1 #n1: #deln #delp: DEL T #rate I #excp #n0 -0.17 * #n1 -0.83 * #deln: DEL T #rate I #excn #p0 -0.17 * #p1 -0.83 * + #dec * #idxp: #samp #rate * #idxn: #rate #idxp - #sig : #delp #idxp @ #deln #idxn @ #init: ENV D #rate #rot : APF F #freq 1.15 * A #vol I #sig 1 #init - * #excp #init * #out : ENV A 0.001 S #time 0.101 - D 0.1 I #rot",
		"bell":"#vol: 1 #freq: 120 #time: 3 #sin1: SIN F #freq 1.00 * H 0.500 #env1: ENV R #time 1 / I #sin1 #sin2: SIN F #freq 2.25 * H 0.250 #env2: ENV R #time 2 / I #sin2 #sin3: SIN F #freq 3.93 * H 0.125 #env3: ENV R #time 3 / I #sin3 #sin4: SIN F #freq 8.89 * H 0.125 #env4: ENV R #time 4 / I #sin4 #out: #env1 #env2 + #env3 + #env4 + #vol *",
		// Percussion
		"hihat":"#vol: 0.2 #freq: 7000 #time: 0.1 #sig: NOI H 0.7 #vol * #hpf: HPF F #freq I #sig #bpf: BPF F #freq 1.4 * I #sig #out: ENV A 0.005 R #time 0.005 - I #hpf #bpf",
		"kick" :"#vol: 0.3 #freq: 80 #time: 0.2 #f: SAW F 1 #time / L #freq H #freq .25 * #sig1: NOI H 8 #sig2: TRI F #f H 1.8 #lpf: LPF F #f B 1.75 I #sig1 #sig2 #out: ENV A 0.005 R #time 0.005 - I #lpf #vol *",
		"snare":"#vol: 0.1 #freq: 200 #time: 0.2 #f: SAW F 1 #time / L #freq H #freq .5 * #sig1: NOI H 1 #sig2: TRI F #f .5 * H 1 #hpf: HPF F #f I #sig1 #sig2 #lpf: LPF F 10000 I #hpf #out: ENV A 0.005 R #time 0.005 - I #lpf #vol *",
		// Wind
		"flute":"#vol: 1 #freq: 200 #time: 2.0 #noi: NOI #nenv: ENV S #time .5 * I #noi #lpf: LPF F #freq B 2 I #nenv #sig: #del -.95 * #lpf #del: DEL T .5 #freq / I #sig #out: #sig",
		"tuba" :"#vol: 1 #freq: 300 #time: 2.0 #noi: NOI #nenv: ENV R #time I #noi #lpf: LPF F #freq I #nenv #sig: #del .95 * #lpf #del: DEL T .02 I #sig #out: #sig"
	};


	static sfxload(name,vol,freq,time) {
		let str=Audio.sfxlib[name];
		let sil=time;
		if (str===undefined) {throw "unknown effect: "+name;}
		if (vol !==undefined) {str=str.replace( /#vol: \S*/i,`#vol : ${ vol.toFixed(6)}`);}
		if (freq!==undefined) {str=str.replace(/#freq: \S*/i,`#freq: ${freq.toFixed(6)}`);}
		if (time!==undefined) {str=str.replace(/#time: \S*/i,`#time: ${time.toFixed(6)}`);}
		else {time=5;sil=0.1;}
		return Audio.SFX(str,time,sil);
	}


	static sfxplay(name,vol,freq,time) {
		Audio.sfxload(name,vol,freq,time).play();
	}

}
