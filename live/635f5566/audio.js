let actx
let master
let panner
let samples = [];
let numSamples = 10;
let recordDest
let audioSettings = {
	muted: false,
	started: false,
}

export let mute = () => {
	audioSettings.muted = !audioSettings.muted
	master.gain.setValueAtTime(audioSettings.muted ? 0 : 0.1, actx.currentTime);
}

export let playRandomSample = (r,pan,dist,snd,pbr,offset) => {
	if (!r || !actx)
		return

	if (actx.state !== 'running') {
		actx.resume()
		return
	}

	try {    
	    const source = actx.createBufferSource();
	    source.buffer = samples[snd];
	    source.playbackRate.value = pbr
	    const gain = actx.createGain();
	    source.connect(gain)
	    gain.connect(master);
	    gain.gain.setValueAtTime(dist, actx.currentTime+offset);
	    panner.pan.value = pan//r() * 2 - 1
	    source.start(actx.currentTime+offset)
	} catch(e) {
		console.log(e)
	}
}

export let captureStream = () => {
	return recordDest.stream;
}

let setupAudio = async () => {
	actx = new AudioContext();
	
	master = actx.createGain();
	master.gain.value = 0.1
	panner = actx.createStereoPanner()
	master.connect(panner)
	panner.connect(actx.destination)
	recordDest = actx.createMediaStreamDestination();
	panner.connect(recordDest)


	for (let i = 1; i <= numSamples; i++) {
		const url = "sounds/"+i+".mp3";
		const audioBuffer = await fetch(url)
    .then(res => res.arrayBuffer())
    .then(buffer => actx.decodeAudioData(buffer))
    .then(b => samples.push(b))
	}

	if (actx.state == 'running')
		audioSettings.started = true
}


export let playPause = () => {
	if (!audioSettings.started)
		setupAudio();
}
export let isStarted = () => {
	return !audioSettings.muted && actx.state == "running"
}

export let isMuted = () => {
	return audioSettings.muted
}

export let click = () => {
	if (!audioSettings.started) {
		audioSettings.started = true
		actx.resume()
	}
}