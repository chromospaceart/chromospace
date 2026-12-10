export const prng = (seed) => {
	let S=Uint32Array.of(9,7,5,3);
	let R=(a=1)=>a*(a=S[3],S[3]=S[2],S[2]=S[1],a^=a<<11,S[0]^=a^a>>>8^(S[1]=S[0])>>>19,S[0]/2**32);
	[...seed+'ThxPiter'].map(c=>R(S[0]^=c.charCodeAt()*S[3]));
	return R;
}

export let r = Math.random
export let rb = () => r() > .5
export let rn = (a, b) => a + (b - a) * r()
export let ri = (a, b) => Math.floor(rn(a, b + 1))
export let rc = (list) => list[ri(0, list.length - 1)]
export let ra = (n) => [...Array(n)].reduce(sum => sum + r(), 0) / n;
export let rr = (seed) => {r = prng(seed)}