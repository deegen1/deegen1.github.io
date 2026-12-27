/*------------------------------------------------------------------------------


demo.js - v2.00

Copyright 2024 Alec Dee - MIT license - SPDX: MIT
2dee.net - akdee144@gmail.com


--------------------------------------------------------------------------------
TODO


Replace xylophone function with script.


*/
/* npx eslint demo.js -c ../../standards/eslint.js */


import {Audio} from "./audio.js";
import {Env,Random,Input,Draw} from "./library.js";
Audio.initdef().mute(0);


//---------------------------------------------------------------------------------
// Instrument Demo


export class InstrumentSim {

	constructor(mode,canvid,textid,playid) {
		let zones=[];
		if (mode==="xylophone") {
			mode=0;
			let bars=15;
			for (let i=0;i<bars;i++) {
				let l=1-0.027670*i;
				zones.push({time:0,freq:200/(l*l),vol:0.5,energy:0,len:l});
			}
		} else {
			mode=1;
			zones=[
				{name:"e",freq:329.63,vol:0.45,energy:0},
				{name:"B",freq:246.94,vol:0.50,energy:0},
				{name:"G",freq:196.00,vol:0.55,energy:0},
				{name:"D",freq:146.83,vol:0.60,energy:0},
				{name:"A",freq:110.00,vol:0.65,energy:0},
				{name:"E",freq: 82.41,vol:0.70,energy:0}
			];
			// Rule of 18 fret positions.
			let fretpos=[],fpos=0;
			for (let i=0;i<23;i++) {
				fretpos.push(fpos);
				fpos+=(1-fpos)/18;
			}
			this.fretpos=fretpos;
		}
		this.zones=zones;
		this.mode=mode;
		this.hitarr=[];
		this.hits=0;
		let canv=document.getElementById(canvid);
		this.input=new Input(canv);
		this.input.disablenav();
		this.canvas=canv;
		this.draw=new Draw(canv);
		this.click=-1;
		this.playing=-1;
		this.frameprev=0;
		// Automatic player.
		this.autotime=0;
		this.autonotes=[];
		this.autopos=0;
		this.autotext=document.getElementById(textid);
		let st=this;
		if (this.autotext) {
			this.autoplay=document.getElementById(playid);
			if (this.autoplay) {this.autoplay.onclick=function(){st.autotoggle();return false;};}
		}
		function update() {
			if (st.update()) {requestAnimationFrame(update);}
		}
		requestAnimationFrame(update);
	}


	static generatestring(volume=1.0,freq=200,pos=0.5,inharm=0.00006,time=3,sndfreq=44100) {
		// Jason Pelc
		// http://large.stanford.edu/courses/2007/ph210/pelc2/
		// Stop when e^(-decay*time/sndfreq)<=cutoff
		const cutoff=1e-3;
		freq/=sndfreq;
		let harmonics=Math.ceil(0.5/freq);
		let sndlen=Math.ceil(sndfreq*time);
		let snd=new Audio.Sound(sndfreq,sndlen);
		let data=snd.data;
		// Generate coefficients.
		if (pos<0.0001) {pos=0.0001;}
		if (pos>0.9999) {pos=0.9999;}
		let listen=pos; // 0.16;
		let c0=listen*Math.PI;
		let c1=(2*volume)/(Math.PI*Math.PI*pos*(1-pos));
		let c2=freq*Math.PI*2;
		let decay=Math.log(0.01)/sndlen;
		let rnd=new Random();
		// Process highest to lowest for floating point accuracy.
		for (let n=harmonics;n>0;n--) {
			// Calculate coefficients for the n'th harmonic.
			let n2=n*n;
			let harmvol=Math.sin(n*c0)*c1/n2;
			if (Math.abs(harmvol)<=cutoff) {continue;}
			// Correct n2 by -1 so the fundamental = freq.
			let ihscale=n*Math.sqrt(1+(n2-1)*inharm);
			let harmdecay=decay*ihscale;
			let harmmul=Math.exp(harmdecay);
			let harmlen=Math.ceil(Math.log(cutoff/Math.abs(harmvol))/harmdecay);
			if (harmlen>sndlen) {harmlen=sndlen;}
			// Randomize the phase to prevent aliasing.
			let harmfreq=c2*ihscale;
			let harmphase=rnd.gets()*3.141592654;
			// Generate the waveform.
			for (let i=0;i<harmlen;i++) {
				data[i]+=harmvol*Math.sin(harmphase);
				harmvol*=harmmul;
				harmphase+=harmfreq;
			}
		}
		// Taper the ends.
		let end=Math.ceil(0.01*sndfreq);
		end=end<sndlen?end:sndlen;
		for (let i=0;i<end;i++) {let u=i/end;data[i]*=u;}
		end=Math.ceil(0.5*sndfreq);
		end=end<sndlen?end:sndlen;
		for (let i=0;i<end;i++) {let u=i/end;data[sndlen-1-i]*=u;}
		return snd;
	}


	static createxylophone(volume=1.0,freq=250,pos=0.5,time=2.2,sndfreq=44100) {
		// freq = constant / length^2
		return InstrumentSim.generatestring(volume,freq,pos,0.374520,time,sndfreq);
	}


	playinst(id,pos) {
		// Generate the string sound and visual cues.
		let zone=this.zones[id];
		pos=pos>0?pos:0;
		pos=pos<1?pos:1;
		let col=(id+pos)/this.zones.length;
		let mode=this.mode;
		let freq=zone.freq,vol=zone.vol;
		if (!mode) {
			col=1-col;
			InstrumentSim.createxylophone(vol,freq,0.2+pos*0.6).play();
		} else {
			let fret=this.fretpos;
			let min=fret[fret.length-1];
			freq/=1-pos*min;
			let snd=Audio.sfxload("string",vol,freq);
			snd.play();
		}
		this.hitarr[this.hits++]={time:performance.now(),id:id,pos:pos,col:col};
		zone.energy+=1;
	}


	autotoggle() {
		// If we're already playing, stop and reset.
		let notelen=this.autonotes.length;
		if (this.autopos<notelen) {
			this.autopos=notelen;
			return;
		}
		// Restart the autoplay state and parse the text box.
		// Format: delta1 note1, delta2 note2, ...
		let mode=this.mode;
		let text=this.autotext.value;
		let time=0;
		let autonotes=[];
		let pairs=text.split(",");
		let zones=this.zones.length;
		let fretpos=this.fretpos;
		let frets=fretpos?fretpos.length-1:0;
		for (let pair of pairs) {
			let param=pair.trim().split(/\s+/g);
			if (param.length!==2) {continue;}
			let delta=parseFloat(param[0]);
			if (isNaN(delta)) {continue;}
			time+=delta;
			let note=param[1],id,pos=0.3;
			if (!mode) {
				id=parseInt(note);
			} else {
				id="eBGDAE".indexOf(note[0]);
				pos=parseInt(note.slice(1));
				if (isNaN(pos)) {continue;}
				pos=pos>0?pos:0;
				pos=pos<frets?pos:frets;
				pos=fretpos[pos]/fretpos[frets];
			}
			if (!(id>=0 && id<zones)) {continue;}
			autonotes.push({time:time,id:id,pos:pos});
		}
		this.playing=1;
		this.autotime=performance.now();
		this.autopos=0;
		this.autonotes=autonotes;
		this.autoplay.innerHTML="&#9632;&nbsp;stop";
	}


	autoupdate() {
		// Play the notes.
		let notes=this.autonotes;
		let notelen=notes.length;
		let notepos=this.autopos;
		if (notepos===notelen) {
			notepos++;
			this.autoplay.innerHTML="&#9658;&nbsp;play";
		} else if (notepos<notelen) {
			this.playing=1;
			let time=(performance.now()-this.autotime)/1000;
			while (notepos<notelen && notes[notepos].time<=time) {
				let note=notes[notepos++];
				this.playinst(note.id,note.pos);
			}
		}
		this.autopos=notepos;
	}


	update(frametime) {
		// Get the timestep. Prevent steps that are too large.
		let dt=(frametime-this.frameprev)*0.001;
		dt=dt<0.1?dt:0.1;
		dt=dt>0.0?dt:0.0;
		this.frameprev=frametime;
		// If we're not playing and not visible, skip.
		let canv=this.canvas;
		let input=this.input;
		input.update();
		this.autoupdate();
		let playing=this.playing;
		if (!playing && !Env.IsVisible(canv)) {return true;}
		// Resize.
		let draw=this.draw;
		let imgw=draw.img.width,imgh=draw.img.height;
		let scale=Math.round(canv.scrollWidth);
		scale=scale>100?scale:100;
		if (playing<0 || imgw!==scale) {
			playing=1;
			imgw=scale;
			imgh=Math.round(imgw/4);
			canv.width =imgw;
			canv.height=imgh;
			draw.img.resize(imgw,imgh);
		}
		// If there's no new inputs, skip.
		let mpos=input.getmousepos();
		let mx=mpos[0],my=mpos[1];
		let mdown=input.getkeydown(input.MOUSE.LEFT);
		if (!playing) {
			if (mx<0 || mx>=imgw || my<0 || my>=imgh) {mx=0;my=0;}
			if (this.mx===mx && this.my===my && this.mdown===mdown) {return true;}
		}
		this.mx=mx;this.my=my;this.mdown=mdown;
		playing=0;
		// Update the canvas.
		let zonearr=this.zones;
		let zones=zonearr.length;
		draw.fill(0,0,0,255);
		let mode=this.mode;
		let hover=-1;
		let click=this.click;
		// Scale the layout based on guitar or xylophone.
		let x,w,xmul;
		let y,h,ymul;
		if (mode===0) {
			xmul=imgw/(zones+2);
			ymul=0;
			w=xmul*0.8;
			h=imgh*0.9;
			x=(imgw-xmul*(zones-1)-w)/2;
			y=(imgh-h)/2;
		} else {
			x=imgw*0.05;
			w=imgw*0.98-x;
			xmul=0;
			ymul=imgh/(zones+0.5);
			h=ymul*0.8;
			y=(imgh-ymul*(zones-1)-h)/2;
		}
		let decay=Math.pow(0.75,dt);
		for (let i=0;i<zones;i++) {
			let zone=zonearr[i];
			zone.x=x;zone.y=y;
			zone.w=w;zone.h=h;
			let th=mode?h:h*zone.len;
			let high=64;
			if (mx>=x && mx<x+w && my>=y && my<y+th) {
				hover=i;
				high=128;
				if (mdown && click!==i) {
					let u=mode?(mx-x)/w:(my-y)/h;
					this.playinst(i,u);
				}
			}
			let energy=zone.energy;
			if (energy>0.01) {playing=1;}
			else {energy=0;}
			zone.energy=energy*decay;
			draw.setcolor(255,255,255,255);
			let px=0,py;
			if (mode===0) {
				draw.fillrect(x,y,w,th);
				px=py=w*0.02;
			} else {
				draw.filltext(x*0.5,y+th*0.5,zone.name,0.025*imgw,0.5,0.5);
				py=h*0.45;
				high*=2;
			}
			let u=i/(zones-1),v=1-u;
			if (!mode) {let t=u;u=v;v=t;}
			let n=255.5/Math.sqrt(u*u+v*v);
			high*=1-energy;
			let r=v*n*energy+high,g=32*energy+high,b=u*n*energy+high;
			draw.setcolor(r,g,b,255);
			draw.fillrect(x+px,y+py,w-px*2,th-py*2);
			x+=xmul;
			y+=ymul;
		}
		this.click=mdown?hover:-1;
		// Update hit marks.
		let hitarr=this.hitarr;
		let hits=this.hits,hitidx=0;
		let time=performance.now();
		for (let i=0;i<hits;i++) {
			let hit=hitarr[i];
			let t=(time-hit.time)/1000;
			let a=Math.exp(-1.316*t);
			if (a>=0.01) {
				let zone=zonearr[hit.id];
				let pos=hit.pos;
				x=zone.x;y=zone.y;w=zone.w;h=zone.h;
				if (mode) {x+=w*pos;y+=h*0.5;}
				else      {y+=h*pos;x+=w*0.5;}
				let u=hit.col,v=1-u,n=255.5/Math.sqrt(u*u+v*v);
				draw.setcolor(Math.floor(v*n),0,Math.floor(u*n),a*255);
				draw.filloval(x,y,0.0225*imgw);
				let tmp=hitarr[hitidx];
				hitarr[hitidx++]=hit;
				hitarr[i]=tmp;
				playing=1;
			}
		}
		this.hits=hitidx;
		this.playing=playing;
		draw.screenflip();
		return true;
	}

}


//---------------------------------------------------------------------------------
// Effect Editor


export class EffectEditor {

	constructor(displayid,outputid,playid,compileid,downloadid,dropdownid,inputid) {
		this.snd=new Audio.Sound(44100,0);
		this.str="";
		this.cachesnd=this.snd.copy();
		this.cachestr=this.str;
		this.audio=Audio.initdef();
		// Get UI elements.
		this.uidisp=document.getElementById(displayid);
		this.uiout =document.getElementById(outputid);
		this.uiplay=document.getElementById(playid);
		this.uicomp=document.getElementById(compileid);
		this.uidown=document.getElementById(downloadid);
		this.uidrop=document.getElementById(dropdownid);
		this.uiedit=document.getElementById(inputid);
		// Add dropdown examples.
		let droparr=[
			"beep","electricity","explosion","harddrive","hihat",
			"knock","laser","missile","phone","<blank>"
		];
		for (let name of droparr) {this.uidrop.add(new Option(name,name));}
		// Setup UI interactions.
		let st=this;
		this.uidrop.onchange=function() {st.setexample();};
		this.uidrop.value="harddrive";
		this.setexample();
		let play=document.getElementById(playid);
		let edit=this.uiedit;
		play.onclick=function() {st.play(play,edit);};
		let comp=document.getElementById(compileid);
		comp.onclick=function() {st.compile();};
		// Remake the SVG on window resize.
		window.addEventListener("resize",()=>{st.render();});
		this.compile();
	}


	setexample() {
		let opt=this.uidrop.selectedOptions[0];
		let name=opt.value;
		let str="";
		if (name==="phone") {
			str=`
				'Phone Dial + Ring
				#toggle: SQR F 0.5 H 480 L 350
				#sin1: SIN F 440
				#sin2: SIN F #toggle
				#sig1: BPF F 2000 B 12 I #sin1 #sin2 + .9 < -.9 >
				#sig2: BPF F 400 B 3 I #sig1
				#hpf1: HPF F 90 I #sig1 .15 * .06 < -.06 > #sig2
				#hpf2: HPF F 90 I #hpf1 A .25
				#out : ENV A .01 S 1.98 R .01 I #hpf2
			`;
		} else if (name==="explosion") {
			str=`
				'Explosion
				#vol: 5
				#freq: 300
				#time: 2
				#u: #freq #freq 1000 + /
				#noi: NOI
				#lpf: LPF F #freq B 1 A 1 #u - I #noi
				#bpf: BPF F #freq B 2 A #u I #noi
				#del: DEL T 0.15 #u * 0.75 + I 0.5 #u * 0.9 - #sig *
				#sig: #del #lpf #bpf
				#out: ENV A 0.01 R #time 0.01 - I #sig #vol *
			`;
		} else if (name==="hihat") {
			str=`
				'Hihat
				#vol : 1.0
				#freq: 7000
				#time: 0.1
				#sig : NOI H 0.7 #vol *
				#hpf : HPF F #freq I #sig
				#bpf : BPF F #freq 1.4 * I #sig
				#out : ENV A 0.005 R #time 0.005 - I #hpf #bpf
			`;
		} else if (name==="knock") {
			str=`
				'Knocking
				#sig  : NOI H 20
				#bpf1 : BPF F 100 B 2 I #sig
				#bpf2 : BPF F 100 B 2 I #bpf1
				#knock: ENV A 0.001 R 0.199 I #bpf2
				#del  : DEL T 0.3 I #knock #del
				#alive: NOI H 0.001
				#out  : ENV A 0 S 0.9 R 0 I #alive #knock #del
			`;
		} else if (name==="laser") {
			str=`
				'Space laser
				#vol : 2
				#freq: 10000
				#time: .25
				#t   : SAW F 1 #time / L 0 H #time
				#del1: DEL T #t .01 * I #sig -.35 *
				#del2: DEL T #t .10 * I #sig -.28 *
				#del3: DEL T #t .20 * I #sig -.21 *
				#del4: DEL T #t .60 * I #sig -.13 *
				#osc : SIN F #freq H 0.7
				#sig : #osc #del1 #del2 #del3 #del4
				#out : ENV A 0.01 R #time .01 - I #sig #vol *
			`;
		} else if (name==="electricity") {
			str=`
				'Electric Current
				#freq: 159
				#saw0: SAW F #freq
				#saw1: SAW F #freq 1.002 *
				#sig : LPF F 3000 I #saw0 #saw1 + 0.5 < -0.5 >
				#out : ENV S 2 I #sig 0.5 *
			`;
		} else if (name==="beep") {
			str=`
				'Computer beep
				#vol : .5
				#freq: 1500
				#time: 0.1
				#osc1: NOI H .4
				#osc2: TRI F #freq
				#bpf : BPF F #freq B .0012 #freq * I #osc1 #osc2
				#sig : ENV A .01 S #time .01 - .5 * R #time .01 - .5 * I #bpf #vol *
				#del  : DEL T 0.3 I #sig #del
				#alive: NOI H 0.001
				#out  : ENV A 0 S 0.9 R 0 I #alive #sig #del
			`;
		} else if (name==="missile") {
			str=`
				'Plasma Missile
				#noi1: NOI H 1000
				#noi2: #noi1 1 < -1 >
				#freq: TRI F 20 H 1000 L 100
				#sigl: LPF F #freq I #noi2 B 1
				#sigb: BPF F #freq I #noi2 B 2
				#out : ENV A .015 R .985 I #sigl #sigb
			`;
		} else if (name==="harddrive") {
			str=`
				'Crunchy Harddrive
				#f1  : TRI F 9 L 0 H -0.9
				#f2  : TRI F 7 H 0.001 L 0.1
				#f3  : TRI F 78
				#comb: DEL T #f2 I #comb #f1 * #f3 +
				#bpf : BPF F 300 I #comb #f3
				#out : ENV A 0.01 S 1.9 R 0.09 I #bpf
			`;
		}
		str=str.replace(/\t/g,"").trim();
		this.uiedit.value=str;
		this.compile();
	}


	clear() {if (this.uiout) {this.uiout.value="";}}


	log(str) {
		let out=this.uiout;
		if (out) {
			out.value+=(out.value?"\n":"")+str;
			out.scrollTop=out.scrollHeight;
		}
	}


	compile(str) {
		if (str===undefined) {str=this.uiedit.value;}
		this.clear();
		if (str===this.cachestr) {
			this.log("already compiled");
			this.log("length: "+this.snd.time.toFixed(3)+"s");
			return true;
		}
		let time=performance.now();
		try {
			// Generate 5 seconds of audio, or until there's 0.1s of silence.
			let snd=Audio.SFX(str,5,0.1);
			this.log("compile: "+((performance.now()-time)/1000).toFixed(3)+"s");
			this.log("length : "+snd.time.toFixed(3)+"s");
			let freq=PrimaryFrequency(snd);
			this.log("freq   : "+freq.toFixed(3)+"hz");
			this.snd=snd;
			this.cachestr=str;
			this.cachesnd=snd.copy();
			this.render();
			return true;
		} catch(error) {
			this.log(error);
			return false;
		}
	}


	render() {
		// Render the sound as an SVG path for best clarity.
		let svgobj=this.uidisp;
		let snd=this.cachesnd;
		let sh=svgobj.viewBox.baseVal.height,smid=sh*0.5;
		let sw=Math.round(sh*svgobj.clientWidth/svgobj.clientHeight);
		svgobj.viewBox.baseVal.width=sw;
		let sndlen=snd.len;
		let snddata=snd.data;
		let path="";
		if (sndlen<=sw) {
			let xmul=(sw-1)/(sndlen-1),ymul=0.5*sh;
			for (let i=0;i<sndlen;i++) {
				let x=i*xmul,y=smid-snddata[i]*ymul;
				path+=`${i?"L":"M"} ${x.toFixed(3)} ${y.toFixed(3)} `;
			}
			path=`<path class="highstroke" fill="none" d="${path}" />`;
		} else {
			// Shrink by summing and averaging.
			let xmul=(sndlen-1)/sw,ymul=0.5*sh;
			let top=`M 0 ${smid} `,bot="Z";
			for (let x=0;x<sw;x++) {
				let x0=x*xmul,x1=x0+xmul;
				x1=x1<=sndlen-1?x1:(sndlen-1);
				let min=Infinity,max=-Infinity;
				while (true) {
					let lx=Math.floor(x0),rx=lx+1;
					rx=rx<sndlen-1?rx:(sndlen-1);
					let u=x0-lx;
					let y=snddata[lx]*(1-u)+snddata[rx]*u;
					min=min<y?min:y;
					max=max>y?max:y;
					if (x0===x1) {break;}
					x0=rx<x1?rx:x1;
				}
				min=smid-min*ymul+0.5;
				max=smid-max*ymul-0.5;
				top=top+`V ${max.toFixed(3)} h 1 `;
				bot=`V ${min.toFixed(3)} h -1 `+bot;
			}
			path=`<path class="highfill" stroke="none" d="${top+bot}" />`;
		}
		svgobj.innerHTML=`<line class="forestroke" style="stroke-width:1px"
		                  x1=0 y1=${smid} x2=${sw} y2=${smid} />\n${path}`;
	}


	download() {
		this.log("saving to EffectEditor.wav");
		let snd=this.cachesnd;
		snd.savefile("EffectEditor.wav");
	}


	stop() {
		// Stop the current sound and reset the play button.
		let play=this.lastplay;
		if (play) {
			let inst=this.inst;
			if (inst && inst.playing) {
				this.log("stopping");
				inst.remove();
			} else {
				this.log("finished");
			}
			this.inst=null;
			this.lastplay=null;
			play.innerHTML="&#9658; Play";
			let edit=this.lastedit;
			let st=this;
			play.onclick=function() {st.play(play,edit);};
		}
	}


	play(play,edit) {
		this.stop();
		if (!this.compile(edit.value)) {return;}
		this.inst=this.snd.play();
		if (this.inst) {
			this.lastplay=play;
			this.lastedit=edit;
			let st=this;
			play.innerHTML="&#9632; Stop";
			play.onclick=function() {st.stop();};
			this.log("playing");
			function update() {
				if (st.update()) {requestAnimationFrame(update);}
			}
			requestAnimationFrame(update);
		} else {
			this.inst=null;
			this.log("unable to play effect");
		}
	}


	update() {
		if (!this.inst || !this.inst.playing) {
			this.stop();
			return false;
		}
		return true;
	}

}


//---------------------------------------------------------------------------------
// Biquad Filters


function CompressPoints(ret,points,len,maxpoints) {
	// Reduces number of points to render for a SVG.
	if (len<=maxpoints) {
		for (let i=0;i<len;i++) {ret[i]=points[i];}
		for (let i=len;i<maxpoints;i++) {ret[i]=0;}
		return;
	}
	let sum=0,rem=0,val,j=0;
	for (let i=0;i<len;i++) {
		val=points[i];
		sum+=val*maxpoints;
		rem+=maxpoints;
		if (rem>=len) {
			rem-=len;
			val*=rem;
			ret[j++]=(sum-val)/len;
			sum=val;
		}
	}
}


function Spectrogram(arr,len) {
	// Copy the array. If len isn't a power of 2, pad it with 0's.
	let orig=len??arr.length;
	let bits=0;
	while (len>(1<<bits)) {bits++;}
	len=1<<bits;
	// Swap the array elements to reproduce the recursion of the standard algorithm.
	let real=new Array(len);
	let imag=new Array(len);
	for (let i=0;i<len;i++) {
		let rev=0;
		for (let b=0;b<bits;b++) {rev+=rev+((i>>>b)&1);}
		real[i]=rev<orig?arr[rev]:0;
		imag[i]=0;
	}
	// Butterfly transform.
	for (let part=2;part<=len;part+=part) {
		let hpart=part>>>1;
		for (let h=0;h<hpart;h++) {
			let ang=(h/hpart)*Math.PI;
			let wr=Math.cos(ang),wi=Math.sin(ang);
			for (let i=h;i<len;i+=part) {
				// w*v
				let j=i+hpart;
				let ur=real[i],ui=imag[i];
				let vr=real[j],vi=imag[j];
				let tr=wr*vr-wi*vi;
				let ti=wi*vr+wr*vi;
				real[i]=ur+tr;
				imag[i]=ui+ti;
				real[j]=ur-tr;
				imag[j]=ui-ti;
			}
		}
	}
	for (let i=0;i<len;i++) {
		let x=real[i],y=imag[i];
		real[i]=Math.sqrt(x*x+y*y);
	}
	return real;
}


function PrimaryFrequency(snd) {
	let mag=Spectrogram(snd.data,snd.len);
	let len=mag.length;
	let maxmag=0,maxfreq=0;
	for (let i=0;i<(len>>>1);i++) {
		let m=mag[i];
		if (maxmag<m) {maxmag=m;maxfreq=i;}
	}
	return maxfreq*snd.freq/len;
}


export function FilterDiagrams() {
	// Draw pass-filter diagrams.
	let freq=44100,len=1<<16;
	let bqparams=[
		{id:"bq_none"     ,str:"#out: NOI H 0.25"},
		{id:"bq_lowpass"  ,str:"#out: LPF I #noi F 440 B 1 A 1.5"},
		{id:"bq_highpass" ,str:"#out: HPF I #noi F 440 B 1 A 0.3"},
		{id:"bq_bandpass" ,str:"#out: BPF I #noi F 440 B 1 A 2"},
		{id:"bq_notch"    ,str:"#out: NPF I #noi F 440 B 5 A 0.3"}
	];
	let sfxpref="#noi: NOI ";
	let svgwidth=1020,svgheight=120,svgpad=20,svgpoints=svgwidth-svgpad*2;
	for (let i=0;i<bqparams.length;i++) {
		let param=bqparams[i];
		let tr=document.getElementById(param.id);
		if (!tr) {continue;}
		let snd=Audio.SFX(sfxpref+param.str,len/freq,10,freq);
		let data=snd.data;
		let real=Spectrogram(data,len);
		CompressPoints(real,real,len>>2,svgpoints);
		let svg=`<svg width="100%" viewBox='0 0 ${svgwidth} ${svgheight}' style='background:#000000;'>`;
		let offx=svgpad,offy=svgheight-svgpad;
		svg+=`<path fill='#202040' stroke='#8080ff' stroke-width='1' d='M ${offx} ${offy}`;
		let max=0,min=0;
		for (let j=0;j<svgpoints;j++) {
			let x=real[j];
			max=max>x?max:x;
			min=min<x?min:x;
		}
		let time=Math.floor(0.01*freq);
		if (time>len) {time=len;}
		for (let j=0;j<time;j++) {
			let vmul=j/time;
			data[j]*=vmul;
			data[len-1-j]*=vmul;
		}
		let normx=(svgwidth-svgpad*2)/svgpoints;
		let normy=(svgheight-svgpad*2)/(max-min);
		offy+=normy*min;
		for (let j=0;j<svgpoints;j++) {
			let x=offx+normx*j;
			let y=offy-normy*real[j];
			svg+=` ${x} ${y}`;
		}
		svg+=` ${svgwidth-svgpad} ${svgheight-svgpad} Z'></svg>`;
		let tdl=tr.childNodes[0],tdr=tr.childNodes[1];
		tdr.innerHTML=svg;
		tdr.width="100%";
		tdr.style.background="#000000";
		tdl.width="1%";
		tdl.style.verticalAlign="middle";
		tdl.childNodes[0].onclick=function(){snd.play();return false;};
	}
}
