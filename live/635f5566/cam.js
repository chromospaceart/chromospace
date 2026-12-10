import { vecMatMul4x4, lerpVertex } from './util.js'

let cam = {
	fov: 1.0 / Math.tan(Math.PI/12.2),
	pos: [0, 100, 15200],
	renderPos: [0,0,0],
	rot: [0,0,0],
	rotDelta: [0,0,0],
	posDelta: [0,0,0],
	far: 3500,
	near: 35,
	globalOffsetX: 0,
	globalOffsetY: 0,
}

let projectionMatrix = [
	[1.0, 0.0, 0.0, 0.0],
	[0.0, 1.0, 0.0, 0.0],
	[0.0, 0.0, 1.0, 0.0],
	[0.0, 0.0, 0.0, 1.0]
];

export let up = () => {
	cam.y++;
}

export let setGlobalOffset = (x,y) => {
	if (x !== undefined)
		cam.globalOffsetX = x;
	if (y !== undefined)
		cam.globalOffsetY = y;
}

export let setX = (x) => {
	cam.pos[0] = x
}

export let getX = (x) => {
	return cam.pos[0]
}

export let setZ = (z) => {
	cam.pos[2] = z
}

export let setY = (y) => {
	cam.pos[1] = y
}

export let getZ = () => {
	return cam.pos[2]
}

let access = (property, value) => {
	if (!value)
		return cam[property]

	cam[property] = value
}

export let rot = (angles) => {
	return access("rot", angles)
}

export let pos = (pos) => {
	return access("pos", pos)
}

export let rotDelta = (delta) => {
	return access("rotDelta", delta)
}

export let posDelta = (delta) => {
	return access("posDelta", delta)
}

export let renderPos = (pos) => {
	return access("renderPos", pos)
}

export let newRot = (angles) => {
	cam.oldRot = cam.rot
	cam.newRot = angles
}

export let newRotDelta = (delta) => {
	cam.oldRotDelta = cam.rotDelta
	cam.newRotDelta = delta
}

export let newPosDelta = (delta) => {
	cam.oldPosDelta = cam.posDelta
	cam.newPosDelta = delta
}

export let newPos = (pos) => {
	if (!pos) {
		if (cam.newPos)
			return cam.newPos
		else
			return cam.pos
	}

	cam.oldPos = cam.pos
	cam.newPos = pos
}

export let animate = (start, duration) => {
	let now = Date.now()
	if (now - start < duration) {
		let t = Math.sin(((now-start) / duration) * Math.PI - Math.PI / 2) / 2 + 0.5

		if (cam.newPos)
			cam.pos = lerpVertex(cam.oldPos, cam.newPos, t)
		if (cam.newRot)
			cam.rot = lerpVertex(cam.oldRot, cam.newRot, t)
		if (cam.newRotDelta)
			cam.rotDelta = lerpVertex(cam.oldRotDelta, cam.newRotDelta, t)
		if (cam.newPosDelta)
			cam.posDelta = lerpVertex(cam.oldPosDelta, cam.newPosDelta, t)
		
 	} else {
		cam.newPos = undefined
		cam.oldPos = undefined

		cam.newRot = undefined
		cam.oldRot = undefined

		cam.newRotDelta = undefined
		cam.oldRotDelta = undefined

		cam.newPosDelta = undefined
		cam.oldPosDelta = undefined
	}
}

export let project = (v,w,h) => {
	v[0] += cam.renderPos[0]
	v[1] += cam.renderPos[1]
	v[2] += cam.renderPos[2]

	let p = vecMatMul4x4(v.concat(1.0), projectionMatrix);
	let x = p[0];
	let y = p[1];
	let zw = p[3];
	x /= zw;
	y /= zw;

	x += 1.0;
	x *= 0.5 * w;

	y += 1.0;
	y *= 0.5 * h;
	return [x + cam.globalOffsetX,y + cam.globalOffsetY]
}

export let rs = (ar) => {
	projectionMatrix[0][0] = cam.fov * ar;
	projectionMatrix[1][1] = cam.fov;
	projectionMatrix[2][2] = -(cam.far+cam.near)/(cam.far-cam.near);
	projectionMatrix[2][3] = -2.0*(cam.far*cam.near)/(cam.far-cam.near);
	projectionMatrix[3][2] = 1.0;
	projectionMatrix[3][3] = 0.0;
}