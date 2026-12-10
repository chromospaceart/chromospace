export let get16th = (n,bpm) => {
	return ~~(n / 1000 / 60 * bpm * 4)
}

export let next16th = (n,t,bpm) => {
	return get16th(n,bpm) - get16th(t,bpm) == 1
}

export let get8th = (n,bpm) => {
	return ~~(n / 1000 / 60 * bpm * 2)
}

export let next8th = (n,t,bpm) => {
	return get8th(n,bpm) - get8th(t,bpm) == 1
}

export let getBeat = (n,bpm) => {
	return ~~(n / 1000 / 60 * bpm)
}

export let nextBeat = (n,t,bpm) => {
	return getBeat(n,bpm) - getBeat(t,bpm) == 1
}

export let getBar = (n,bpm) => {
	return ~~(n / 1000 / 60 * bpm / 4)
}

export let nextBar = (n,t,bpm) => {
	return getBar(n,bpm) - getBar(t,bpm) == 1
}

export let getPart = (n,bpm) => {
	return ~~((n / 1000 / 60 * bpm / 4) / 16)
}

export let beforeNextPart = (n,t,bpm) => {
	return getPart(n+bpm * 4 * 6,bpm) - getPart(t,bpm) == 1
}

export let nextPart = (n,t,bpm) => {
	return getPart(n,bpm) - getPart(t,bpm) == 1
}

export let now = Date.now