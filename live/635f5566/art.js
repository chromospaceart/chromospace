import { prng, r, rb, rn, ri, rc, ra, rr } from './random.js'
import * as util from './util.js'
import * as time from './time.js'
import * as cam from './cam.js'
import * as audio from './audio.js'

let params = new URLSearchParams(window.location.search);

let q = params.get("payload")
let p = JSON.parse(q ? atob(q) : "{}");
let hash = p.hash || (Math.random() + 1).toString(16).substring(2);
let editionNumber = p.editionNumber || undefined
let totalEditions = p.totalEditions && p.totalEditions > 1 ? p.totalEditions : undefined
let username = p.input && p.input.$username ? p.input.$username : undefined;

const isBeforeMint = p.editionNumber === 0 && username === undefined

let total = params.get("total")
const isPreview = params.get("machine");
let isPostcard = false

const decodedCollectors = JSON.parse(params.get("c") ? atob(params.get("c")) : "[]");
let collectorData = Object.fromEntries(decodedCollectors);
let displayCollectors = JSON.parse(params.get("d") ? atob(params.get("d")) : "[]");
let visibleMetronomes = JSON.parse(params.get("v") ? atob(params.get("v")) : "[]");

let startTime = time.now()
let currentTime = startTime
let bpm = 96
let doubleTime = 1

let link = {}

let currentPart = time.getPart(currentTime, bpm)
rr(currentPart)
let rh = prng(hash)

let lastLoop = currentTime
let lastTime = performance.now();
let fps = 60;
let lastFrameCount = 0;
//let t = performance.now();

let startPart = time.getPart(startTime, bpm)
let startBar  = time.getBar( startTime, bpm)
let startBeat = time.getBeat(startTime, bpm)

let possiblePatterns = ["random","uniform","all","all","all","rg","rg","rg","sg","sg","sg","index","wave","ring","oscillate","oscillateY","half","halfY","groups","groups","groups","meteor","pause"]
let currentPattern = -1

let positionModes = ["gestures","3dgrid","blocks","cube", "2dgrid", "sphere","blend"]
let currentMode

let animationStart
let animationDuration = 500

let recorder
let chunks = []
let type
let isRecording = false;

let c = document.createElement('canvas'), ctx = c.getContext('2d',{ colorSpace: "display-p3" });
ctx.imageSmoothingEnabled = false;
document.body.append(c)
c.classList.toggle("visible")
let w,h,ar

let aspectRatio = params.get("w") && params.get("h") ? [params.get("w"),params.get("h")] : params.get("a") ? parseFloat(params.get("a")) : 0
let possibleAspectRatios = [0, 1/1, 16/9, 9/16, 2/3, 3/4, [1080,1920], [1920,1080], [3240,1920], [1920,3240]]

let frameCount = 0;
let globalRotationMatrix = []

let gestures = []
let metronomes = []

let currentPalette

let metronomeCount = editionNumber ? editionNumber : 128+Math.ceil(rh() * rh() * 1000);
if (totalEditions && !isPreview)
	metronomeCount = totalEditions
if (params.get("sculpture"))
	metronomeCount = 24
if (total)
	metronomeCount = parseInt(total)

let gestureCount = 96
let currentIteration = params.get("id") ? parseInt(params.get("id")) : undefined
if (editionNumber)
	currentIteration = editionNumber
if (currentIteration > metronomeCount)
	currentIteration = metronomeCount

let groupMets = []
let groupCenter = [0,0,0]
let groupBPM = bpm
let groupRad = 1000

let groups = []

let bpms = [40, 42, 44, 46, 48, 50, 52, 54, 56, 58, 60, 63, 66, 69, 72, 76, 80, 84, 88, 92, 96, 100, 104, 108, 112, 116, 120, 126, 132, 138, 144, 152, 160, 168, 176, 184, 192, 200, 208]

let glyphs = ["/","/","/","|","\\","\\","\\","|"]

let lineShapes = []

let currentAct = false
let currentBpm = undefined
let currentOffset = 0

let lastMouseX = 0;
let lastMouseY = 0;

let lastTouchDistance = null;
let metronomesFiltered = false

let show = {
	ui: !params.get("ui") && !params.get("sculpture"),
	grid: !params.get("gr") && !params.get("sculpture"),
	flower: !params.get("fl") && !params.get("sculpture"),
	shapes: !params.get("sh") && !params.get("sculpture"),
	connectors: !params.get("cn") && !params.get("sculpture"),
	text: !params.get("tx"),
	frame: !params.get("fr") && params.get("sculpture"),
	collector: !params.get("cl"),
}

let zoomedIn = currentIteration && !isPreview ? true : false
let camBackup = {}

let original = true
let isPlaying = true
let isDragging = false
let isRightClick = false
let res = 3

let rs=()=>{	
	let res = parseFloat(params.get("s")) || 2	

	if (aspectRatio.length) {
		res = 1
		c.width = w = aspectRatio[0]
		c.height = h = aspectRatio[1]
		let aRatio = aspectRatio[0]/aspectRatio[1]
		let as = innerWidth / innerHeight
		if (as < aRatio) {
			c.style.width  = innerWidth+'px';
			c.style.height = Math.round(innerWidth / aRatio)+'px';
		} else {
			c.style.height = innerHeight+'px'
			c.style.width = Math.round(innerHeight * aRatio)+'px';
		}
	} else if (aspectRatio == 0) {
		let as = innerWidth / innerHeight
		if (params.get("w")) {
			c.width = w = parseInt(params.get("w"))
			c.height = h = Math.round(w / as)
		} else if (params.get("h")) {
			c.height = h = parseInt(params.get("h"))
			c.width = w = Math.round(h * as)
		} else {
			c.width = w = Math.round(innerWidth * res);
			c.height = h = Math.round(innerHeight * res);
		}
		c.style.height = innerHeight+'px';
		c.style.width  = innerWidth+'px';
	} else {
		let as = innerWidth / innerHeight
		if (as < aspectRatio) {
			c.width = w = Math.round(innerWidth * res);
			c.height = h = Math.round(w / aspectRatio);
			c.style.width  = innerWidth+'px';
			c.style.height = Math.round(innerWidth / aspectRatio)+'px';
		} else {
			c.height = h = Math.round(innerHeight * res);
			c.width = w = Math.round(h * aspectRatio);
			c.style.height = innerHeight+'px'
			c.style.width = Math.round(innerHeight * aspectRatio)+'px';
		}
	}

	let m = document.getElementById("menu")
	m.style.width = parseInt(c.style.width)/2 + "px"
	m.style.height = parseInt(c.style.height)/10 + "px"
	m.style.left = c.offsetLeft + "px"
	m.style.top = c.offsetTop+9*parseInt(c.style.height)/10 + "px"

	ar = h / w;
	cam.rs(ar)
}

let transform = (v,pos,rot) => {
	v = util.vecSub(v,pos)
 	v = util.rotate(v,rot)
	v = util.vecAdd(v,pos)
	v = util.rotate(v, globalRotationMatrix)
	return cam.project(v,w,h)
}

let supportsP3 = () => {
  return CSS.supports('color', 'color(display-p3 1 0 0)');
}

let hexToP3 = (hex) => {
  const hexFull = hex.length === 4
    ? '#' + hex[1] + hex[1] + hex[2] + hex[2] + hex[3] + hex[3]
    : hex;
  const r = parseInt(hexFull.slice(1, 3), 16) / 255;
  const g = parseInt(hexFull.slice(3, 5), 16) / 255;
  const b = parseInt(hexFull.slice(5, 7), 16) / 255;
  return `color(display-p3 ${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)})`;
}

let palettes = [
	{cols: ["#000","#000","#FFF","#FFF","#263148"], bgCols: ["#4F586A"], txtCol: "#fff"},
	{cols: ["#fff"], bgCols: ["#000"], txtCol: "#fff"},
	{cols: ["#fff","#9C9E92","#D3BC8E","#E0D7B5","#E7A43A","#D5732C","#9D401D","#B42619","#313E81","#172C71"], bgCols: ["#000"], txtCol: "#fff"},
	{cols: ["#EDE1C7"], bgCols: ["#E15738"], txtCol: "#EDE1C7"},
	{cols: ["#E15738"], bgCols: ["#F3F1EE"], txtCol: "#000", grdCol: "#E15738"},
	{cols: ["#000"], bgCols: ["#fff"], txtCol: "#000"},
	{cols: ["#000","#0000ff","#fff"], bgCols: ["#ccc"], txtCol: "#000"},
	{cols: ["#F9F2E7"], bgCols: ["#05155E"], txtCol: "#F9F2E7"},
	{cols: ["#BA4038","#5E81A0","#729CAE","#FFFFFF","#D67E50","#FBEDCA"], bgCols: ["#000"], txtCol: "#fff"},
	{cols: ["#EBCA96","#E27D45","#D0DDE6","#699A94","#9FD5C9","#CDE6E7","#A86E5F","#E2D5B7"], bgCols: ["#000"], txtCol: "#fff"},
	{cols: ["#E23E0A","#0C868D", "#FCA206", "#AFD2BA", "#FB978D", "#F1E2B7", "#0F6769"], bgCols: ["#000"], txtCol: "#fff"},
]

let getPalette=()=>{
	let arr = currentPalette.cols.concat(currentPalette.bgCols)
	if (currentPalette.txtCol) arr = arr.concat(currentPalette.txtCol)
	return [...new Set(arr)];
}

let convertPalettes = () => {
	for (let p of palettes) {
		for (let i = 0; i < p.cols.length; i++) {
			p.cols[i] = hexToP3(p.cols[i])
		}

		for (let i = 0; i < p.bgCols.length; i++) {
			p.bgCols[i] = hexToP3(p.bgCols[i])
		}

		if (p.txtCol) {
			p.txtCol = hexToP3(p.txtCol)
		}

		if (p.grdCol) {
			p.grdCol = hexToP3(p.grdCol)
		}
	}
}

let randomPointInGrid = (cellSize) => {
	let grid = {
		x: 3,
		y: 3,
		z: 3,
		cellSize: cellSize || 200 + Math.sqrt(metronomeCount) * 15,
	}

	return([
		ri(-grid.x, grid.x) * grid.cellSize,
		ri(-grid.y, grid.y) * grid.cellSize,
		ri(-grid.z, grid.z) * grid.cellSize,
	])
}

let quadraticBezier = (p0, p1, p2, t) => {
	let x = (1 - t) * (1 - t) * p0[0] + 2 * (1 - t) * t * p1[0] + t * t * p2[0];
	let y = (1 - t) * (1 - t) * p0[1] + 2 * (1 - t) * t * p1[1] + t * t * p2[1];
	let z = (1 - t) * (1 - t) * p0[2] + 2 * (1 - t) * t * p1[2] + t * t * p2[2];

	return [x, y, z];
}


let generateGestures = () => {
	gestures = []

	for (let i = 0; i < gestureCount; i++) {
		let p0 = randomPointInGrid(Math.sqrt(metronomeCount) * 15)
		let p2 = randomPointInGrid(Math.sqrt(metronomeCount) * 15)
		let p1 = util.vecAdd(p0,p2)
		p1[1] /= 2
		let maxDeviation = 1000
		let deviation = [(r()-0.5) * maxDeviation,(r()-0.5) * maxDeviation,(r()-0.5) * maxDeviation]
		p1 = util.vecAdd(p1,deviation)
		
		gestures.push([p0,p1,p2])
	}
}

let calculatePos = (metronome, mode = undefined) => {

	let pos = [0,0,0]
	mode ??= positionModes[Math.floor(metronome.rng()*positionModes.length)]

	if (params.get("mode") && positionModes.includes(params.get("mode")))
		mode = params.get("mode")

	if (mode === "gestures" || mode === "blend") {
		let gesture = gestures[Math.floor(metronome.rng()*gestures.length)]
		let t = metronome.rng()
		let basePos = quadraticBezier(gesture[0],gesture[1],gesture[2],t);
		let maxDeviation = 500
		let deviation = [(metronome.rng()-0.5) * maxDeviation,(metronome.rng()-0.5) * maxDeviation,(metronome.rng()-0.5) * maxDeviation]
		pos = util.vecAdd(basePos, deviation)
	}

	if (mode === "3dgrid" || mode === "cube" || mode === "blend" && metronome.rng() > .5) {
		let side = Math.floor(Math.cbrt(metronomeCount))
		let x,y,z
		let aspect = 10/16
		
		if (mode === "cube") {
				x = Math.floor(Math.cbrt(metronomeCount / aspect))
				y = Math.floor(Math.cbrt(metronomeCount * aspect))
				z = Math.ceil(metronomeCount / (x*y))
		} else {
			x = Math.floor(side / Math.min(1,(aspect/1.2)))
			y = side
			z = metronomeCount / (x*y)
		}



		let grid = {
			x: x,
			y: y,
			z: z,
			xSize: mode === "cube" ? 150 : 200,
			ySize: mode === "cube" ? 150 : 200,
			zSize: mode === "cube" ? 150 : 200,
		}
		pos = [
			-(grid.x/2-0.5) * grid.xSize + ((metronome.pid-1) % grid.x) * grid.xSize,
			-(grid.y/2-0.5) * grid.ySize + (Math.floor((metronome.pid-1) / grid.x) % grid.y) * grid.ySize,
			-(grid.z/2-0.5) * grid.zSize + Math.floor((metronome.pid-1) / (grid.x * grid.y)) * grid.zSize
		]
	}

	if (mode === "blocks") {
		let blocks = [[0,0,0],[Math.cbrt(metronomeCount) * 100,0,0],[-Math.cbrt(metronomeCount) * 100,0,0]]
		let blockIndex = Math.ceil(metronome.pid / (metronomeCount / blocks.length) - 1) % blocks.length
		let indexInBlock = metronome.pid - (blockIndex * Math.floor(metronomeCount / blocks.length))

		let side = Math.floor(Math.cbrt(metronomeCount / blocks.length))
		let x,y,z
		let aspect = 10/16		
		x = side
		y = side
		z = side

		let grid = {
			x: x,
			y: y,
			z: z,
			xSize: 100,
			ySize: 200,
			zSize: 50,
		}

		pos = [
			blocks[blockIndex][0] -(grid.x/2-0.5) * grid.xSize + ((indexInBlock-1) % grid.x) * grid.xSize,
			blocks[blockIndex][1] -(grid.y/2-0.5) * grid.ySize + (Math.floor((indexInBlock-1) / grid.x) % grid.y) * grid.ySize,
			blocks[blockIndex][2] -(grid.z/2-0.5) * grid.zSize + Math.floor((indexInBlock-1) / (grid.x * grid.y)) * grid.zSize
		]

	}

	if (mode === "sculpture") {
		if (metronome.pid > 24)
			pos = [0,0,0]
		else 
			pos = [
				-700 + metronome.pid%8 * 200,
				-300 + Math.floor(metronome.pid/8) * 300,
				0,
			]
	}

	if (mode === "2dgrid") {

		if (metronomeCount == 1) {
			pos = [0,0,0]
		} else {
			let aspect = 1/2
			let y = Math.floor(Math.sqrt(metronomeCount * aspect))
			let x = Math.ceil(metronomeCount / y)
			let grid = {
				x: x,
				y: y,
				xSize: 200,
				ySize: 250,
			}
			pos = [
				-(grid.x/2-0.5) * grid.xSize + ((metronome.pid-1) % grid.x) * grid.xSize,
				-(grid.y/2-0.5) * grid.ySize + (Math.floor((metronome.pid-1) / grid.x) % grid.y) * grid.ySize,
				0
			]
		}
	}

	if (mode === "sphere" || mode === "blend" && metronome.rng() > .5) {
		pos = [
			2 * metronome.rng() * Math.sqrt(metronomeCount * 1994) * Math.sin(metronome.rng() * 2 * Math.PI),
			metronome.rng() * Math.sqrt(metronomeCount * 994) * Math.sin(metronome.rng() * 2 * Math.PI),
			metronome.rng() * Math.sqrt(metronomeCount * 1994) * Math.sin(metronome.rng() * 2 * Math.PI),
		]
	}

	for (let i = 0; i < 3; i++) {
		if (!isFinite(pos[i]))
			return calculatePos(metronome, "sphere")
	}

	return pos
}


let generateMetronomes = () => {
	for (let idx = 1; idx <= metronomeCount; idx++) {
		let x = 0;
		let y = 0;
		let z = 0;
		let pos = [0,0,0]
		let rng = prng(idx)

		let pid = idx
		let rot = [0,Math.PI/2,0]
		let col = undefined
		let pco = undefined
		let txc = undefined
		let len = 150
		let wid = 1
		let bld = 6
		let bpm = undefined
		let off = undefined
		let vis = true
		let pre = false
		let act = undefined
		let fil = false
		let sel = false
		let cas = false
		let txt = true
		let wgt = true
		let snd = Math.ceil(rng() * (10-1))
		let pr1 = 1 + rng() * 0.4 - 0.2
		let pr2 = pr1 + rng() * 0.02 - 0.01
		
		metronomes.push({idx, pid, pos, rot, col, pco, len, wid, bld, bpm, off, vis, pre, act, fil, sel, cas, txt, txc, wgt, snd, pr1, pr2, rng})
	}
}

let getMetronome = (idx) => {
	if (!idx)
		return currentIteration ? metronomes[currentIteration-1] : metronomes[metronomes.length-1]
	return metronomes[idx-1]
}

let renderVertex = (v,s=0.75) => {
	return
	v = util.rotate(v,globalRotationMatrix)
	let p = cam.project(v,w,h);
	ctx.beginPath();
	ctx.arc(p[0],p[1],s * res,0,2*Math.PI);
	ctx.fill();
	ctx.closePath();
}

let renderEdge = (p1, p2) => {
	ctx.beginPath();

	ctx.lineTo(p1[0], p1[1]);
	ctx.lineTo(p2[0], p2[1]);

	ctx.stroke();
	ctx.closePath();
}

let maxAngle = (bpm) => {
	let baseAngle = 25,	referenceBpm = 60
	return baseAngle * Math.sqrt(referenceBpm / bpm);
}

let metronomeAngle = (bpm,off) => {
	let frequency = bpm / 60 / 2;
	let angularFrequency = 2 * Math.PI * frequency;
	return util.degToRad(maxAngle(bpm)) * Math.sin(angularFrequency * time.now()/1000+off);
}

let renderMetronome = (metronome) => {
	let act = metronome.act

	if (frameCount % 2 == 0) {
		let ds = Math.sin(time.now()/2000)
		if (currentPattern == "ring") {
			let dist = metronome.dst || util.dist([0,0,0], metronome.pos)
			let rad = 2000//metronomeCount * 10
			act  = dist < (ds + 1) * rad && dist > (ds + 0.7) * rad
		} else if (currentPattern == "oscillate") {
			let dist = metronome.dst || util.dist([0,0,0], metronome.pos)
			let rad = 3000
			act = metronome.pos[0] > (ds - 0.1) * rad && metronome.pos[0] < (ds + 0.1) * rad
		} else if (currentPattern == "oscillateY") {
			let dist = metronome.dst || util.dist([0,0,0], metronome.pos)
			let rad = 2000
			act = metronome.pos[1] > (ds - 0.1) * rad && metronome.pos[1] < (ds + 0.1) * rad
		} else if (currentPattern == "groups") {
			act = false
			for (let i = 0; i < groups.length; i++) {
				if (groups[i].mets.includes(metronome.idx)) {
					act = true
					metronome.bpm = groups[i].bpm	
					break
				}
			}
			if (act !== metronome.act) {
				metronome.dir = undefined
				metronome.newBpm = true
			}
		} else if (currentPattern == "half") {
			act = Math.sin(time.now() / 1000) > 0 ? metronome.pos[0] <= 0 : metronome.pos[0] >= 0
			if (act !== metronome.act) {
				metronome.dir = undefined
				metronome.newBpm = true
			}
		} else if (currentPattern == "halfY") {
			act = Math.sin(time.now() / 1000) > 0 ? metronome.pos[1] <= 0 : metronome.pos[1] >= 0
			if (act !== metronome.act) {
				metronome.dir = undefined
				metronome.newBpm = true
			}
		} else if (currentPattern == "meteor") {
			metronome.bpm = groupBPM
			let d = time.now() / 500
			let r = (Math.sin(d / 5) + 1) * 500 + 1000
			groupRad = (Math.sin(d / 4) + 1) * 500 + 500
			groupCenter = [Math.sin(d) * r,Math.cos(d) * r,Math.sin(d / 2) * r]
			act = util.dist(groupCenter, metronome.pos) < groupRad
		}

		metronome.act = act
	}

	let vis = metronome.vis
	if (zoomedIn) vis = metronome.idx === getMetronome().idx

	if (!vis)
		return

	if (params.get("bpm"))
		metronome.bpm = parseInt(params.get("bpm"))

	ctx.beginPath();
	ctx.strokeStyle = metronome.col
	ctx.fillStyle = metronome.pco

	let now = time.now()
	let isAnimating = now - animationStart < animationDuration
	if (metronome.newPos && isAnimating) {
		metronome.dst = undefined
		metronome.pos = util.lerpVertex(metronome.oldPos, metronome.newPos, Math.sin(((now-animationStart) / animationDuration) * Math.PI - Math.PI / 2) / 2 + 0.5)
 	} else {
		metronome.newPos = undefined
		metronome.oldPos = undefined
		metronome.dst = util.dist([0,0,0], metronome.pos)
	}
	
	let x = metronome.pos[0]
	let y = metronome.pos[1]
	let z = metronome.pos[2]

	let v1 = [x,y,z]
	let v2 = [x,y - metronome.len,z]

	let angle = act ? metronomeAngle(metronome.bpm, metronome.off + ((bpm-metronome.bpm) / 60)) : 0

	let localRot = util.getRotationMatrix(metronome.rot[0],metronome.rot[1],metronome.rot[2]+angle)
	let p1 = transform(v1,v1,localRot)
	let p2 = transform(v2,v1,localRot)

	let maxCount = 500
	let shouldPlay = metronomeCount < maxCount ? true : r() < maxCount / metronomeCount
	if (zoomedIn && metronome.idx === getMetronome().idx)
		shouldPlay = true
	if (currentPattern === "groups" && groups.flatMap(group => group.mets).includes(metronome.idx))
		shouldPlay = true
	if (metronomesFiltered)
		shouldPlay = true
	if (shouldPlay && act && metronome.dir !== undefined && metronome.newBpm !== true && (angle-metronome.pre < 0 !== metronome.dir )) {
		let pan = util.clamp((p1[0]-w/2)/2000,-1,1)
		let dist = zoomedIn ? 10 : isAnimating ? util.map(util.dist(metronome.pos, cam.newPos()),0,util.dist(cam.newPos(), [0,0,0]),0,1) : util.map(util.dist(metronome.pos, cam.pos()),0,util.dist(cam.pos(), [0,0,0]),0,1)
		let timeOffset = 0
		if (!zoomedIn) {
			dist = Math.min(1,dist)
			timeOffset = metronome.dir ? -(-1*util.degToRad(maxAngle(metronome.bpm))-angle) : util.degToRad(maxAngle(metronome.bpm))-angle
		}
		if (timeOffset < .01)
			audio.playRandomSample(r,pan, dist, metronome.snd, metronome.dir ? metronome.pr1 : metronome.pr2, timeOffset * 0)
	}

	if (metronome.dir !== undefined && metronome.newBpm)
		metronome.newBpm = false
	metronome.dir = angle-metronome.pre < 0
	metronome.pre = angle


	ctx.strokeStyle = metronome.sel ? "#ff0000" : metronome.pco
	ctx.fillStyle = metronome.sel ? "#ff0000" : metronome.pco

	ctx.lineWidth = zoomedIn ? metronome.bld * res : metronome.wid * res
	if (zoomedIn && isAnimating)
		ctx.lineWidth = util.lerp(metronome.wid * res, metronome.bld * res, Math.sin(((now-animationStart) / animationDuration) * Math.PI - Math.PI / 2) / 2 + 0.5)
	
	renderEdge(p1,p2);

	if (metronome.wgt) {
		ctx.lineCap = "square"
		let h = 6
		let w = 3
		let my = y - metronome.len - 10 + (util.clamp(metronome.bpm,40,208)/208) * metronome.len * 0.95
		let m1 = [x,my,z-3]
		let m2 = [x,my,z+3]
		let m3 = [x,my-h,z+w]
		let m4 = [x,my-h,z-w]

		m1 = transform(m1,v1,localRot)
		m2 = transform(m2,v1,localRot)
		m3 = transform(m3,v1,localRot)
		m4 = transform(m4,v1,localRot)

		renderEdge(m1,m2)
		renderEdge(m2,m3)
		renderEdge(m3,m4)
		renderEdge(m4,m1)
		ctx.lineCap = "butt"
	}
	
	if (!zoomedIn && metronome.txt && show.text) {
		let fontsize = h*0.006
		ctx.font = fontsize + "px IBM Plex Mono, monospace";
		ctx.fillStyle = metronome.txc
		let top = metronome.cas ? [x,y-190,z+50] : [x,y-170,z]
		let t1 = util.rotate(top,globalRotationMatrix)
		p1 = cam.project(t1,w,h);

		ctx.textAlign = "center"
		let collector = collectorData[metronome.idx] && displayCollectors.includes(metronome.idx) && show.collector ? collectorData[metronome.idx] : "#"+metronome.idx
		ctx.fillText(collector, p1[0], p1[1]);
	}
}

let drawLine = (v1,v2,rotationMatrix = globalRotationMatrix) => {
	v1 = util.rotate(v1,rotationMatrix)
	v2 = util.rotate(v2,rotationMatrix)
	let p1 = cam.project(v1,w,h);
	let p2 = cam.project(v2,w,h);
	renderEdge(p1,p2)
}

let drawConnector = (v1,v2) => {
	let c1 = [(v1[0]+v2[0])/2, v1[1], (v1[2]+v2[2])/2]
	let c2 = [(v1[0]+v2[0])/2, v2[1], (v1[2]+v2[2])/2]

	v1 = util.rotate(v1,globalRotationMatrix)
	v2 = util.rotate(v2,globalRotationMatrix)
	let start = cam.project(v1,w,h);
	let end = cam.project(v2,w,h);

	c1 = util.rotate(c1,globalRotationMatrix)
	c2 = util.rotate(c2,globalRotationMatrix)

	let cp1 = cam.project(c1,w,h);
	let cp2 = cam.project(c2,w,h);

	ctx.beginPath();

	ctx.moveTo(start[0], start[1]);
	ctx.bezierCurveTo(cp1[0], cp1[1], cp2[0], cp2[1], end[0], end[1]);

	ctx.stroke();
	ctx.closePath();
}

let renderCross = (x,y,z) => {
	let length = 3
	drawLine([x-length,y,z],[x+length,y,z]);
	drawLine([x,y-length,z],[x,y+length,z]);

	return
}

let renderGrid = () => {
	ctx.strokeStyle = currentPalette.grdCol || currentPalette.txtCol
	ctx.fillStyle = currentPalette.grdCol || currentPalette.txtCol
	ctx.lineWidth = 0.5 * res

	let grid = {
		x: 3,
		y: 3,
		z: 3,
		xSize: 200,
		ySize: 200,
		zSize: 200,
	}


	for (let x = -grid.x; x <= grid.x; x++) {
		for (let y = -grid.y; y <= grid.y; y++) {
			for (let z = -grid.z; z <= grid.z; z++) {
				renderCross(x*grid.xSize,y*grid.ySize,z*grid.zSize)

			}
		}
	}

	grid = {
		x: 8,
		y: 3,
		xSize: 100,
		ySize: 200,
		xOff: 0,
		yOff: -100,
	}
	let handleSize = 4

	for (let x = 0; x <= grid.x; x++) {
		drawLine([-grid.x/2 * grid.xSize + x * grid.xSize + grid.xOff, -grid.y/2 * grid.ySize + grid.yOff, 0],[-grid.x/2 * grid.xSize + x * grid.xSize + grid.xOff, grid.y/2 * grid.ySize + grid.yOff, 0])
		for (let y = 0 ; y <= grid.y; y++) {
			drawLine([-grid.x/2 * grid.xSize + grid.xOff, -grid.y/2 * grid.ySize + y * grid.ySize + grid.yOff, 0],[grid.x/2 * grid.xSize + grid.xOff, -grid.y/2 * grid.ySize + y * grid.ySize + grid.yOff, 0])		
		}
	}
}

let drawShape = (vertices) => {
	ctx.beginPath();

	for (let v of vertices) {
		v = util.rotate(v,globalRotationMatrix)
		let p = cam.project(v,w,h);
		ctx.lineTo(p[0],p[1])
	}

	ctx.fill()
	ctx.closePath();
}

let connectors = []
let generateConnectors = () => {
	connectors = []
	let visMets = metronomes.filter((m)=>m.vis)

	for (let i = 0; i < Math.min(300,visMets.length / 2); i++) {
		let m1 = visMets[Math.floor(visMets[i].rng() * visMets.length)]
		let m2 = visMets[Math.floor(visMets[i].rng() * visMets.length)]
		let c = [m1.idx-1,m2.idx-1,m1.col]
		connectors.push(c)
	}
}

let updateConnectors = () => {
	for (let connector of connectors) {
		connector[2] = metronomes[connector[0]].col
	}
}

let renderConnectors = () => {
	if (zoomedIn)
		return
	ctx.lineWidth = 0.5 * res
	for (let i = 0; i < connectors.length; i++) {
		ctx.strokeStyle = connectors[i][2]
		drawConnector(metronomes[connectors[i][0]].pos,metronomes[connectors[i][1]].pos)
	}
}

let renderPosterGrid = () => {
	ctx.lineWidth = 0.5 * res;
	
	ctx.strokeStyle = currentPalette.txtCol
	ctx.fillStyle = currentPalette.txtCol

	renderEdge([w/2,h/3],[w/2,h])
	renderEdge([0,h/3],[w,h/3])
	renderEdge([0,2*h/3],[w,2*h/3])

	if (isPreview)
		return

	ctx.strokeStyle = "#fff"
	ctx.fillStyle = "#fff"
	ctx.globalCompositeOperation = "difference"

	let ctst = currentTime-startTime

	ctx.lineWidth = 32 + (ctst) * 1.5 * h * 0.0015
	renderEdge([0,h/3 + 16],[w/2,h/3 + 16])
	renderEdge([0,2*h/3 + 16],[w/2,2*h/3 + 16])

	ctx.lineWidth = 64 + (ctst) * 2.5 * h * 0.0015
	renderEdge([w/2,h/3 + 32],[w,h/3 + 32])
	renderEdge([w/2,2*h/3 + 32],[w,2*h/3 + 32])

	ctx.globalCompositeOperation = "source-over"
}

let renderFlowers = () => {
	let v1 = [0,0,0]

	ctx.strokeStyle = currentPalette.flowerColor
	ctx.lineWidth = 0.5 * res
	let r = 32
	for (let i = 0; i < r; i++) {
		let offset = time.now() / 8000
		let size = (Math.sin((time.now()) / 10000) / 2 + 1.5)
		let v2 = [Math.sin(i/r * 2 * Math.PI + offset)*200 * size,-1000,Math.cos(i/r * 2 * Math.PI + offset)*200 * size]	
		drawConnector(v1,v2)
	}
}

let renderText = () => {
	
	let fontsize = Math.min(24,h*0.0125)
	let margin = fontsize * 2
	let lineheight = fontsize
	let paragraphSpacing = fontsize / 2
	ctx.font = fontsize * 0.95 + "px Helvetica, Arial, sans-serif";
	ctx.fillStyle = currentPalette.txtCol
	ctx.letterSpacing = fontsize/30+"px"
	
	ctx.textAlign = "left"
	if (zoomedIn) {
		let u = getMetronome().idx === editionNumber ? username : ""
		if (collectorData[getMetronome().idx])
			u = collectorData[getMetronome().idx]
		let userText = ""
		if (u)
			userText = " minted by "+u
		ctx.fillText("Metronome #"+getMetronome().idx+userText,w/2,margin);
		ctx.fillText("Double click to view performance",w/2,margin+lineheight);
	} else {
		ctx.fillText(getTitle(),w/2,margin);
		if (params.get("solo"))
			ctx.fillText("Solo by "+params.get("solo"),w/2,margin+lineheight);
		else
			ctx.fillText("Andreas Rau, 2025",w/2,margin+lineheight);
	}
	
	let e = new Date()
	let dateString = e.toLocaleString('en-US', {
		weekday: 'short',
		year: 'numeric',
	  month: 'short',
	  day: 'numeric',
	  hour: '2-digit',
	  minute: '2-digit',
	  second: '2-digit',
	  fractionalSecondDigits: 3,
	  hour12: false,
	});
	let audioInstruction = audio.isStarted() ? "" : "· Click to unmute"
	ctx.fillText(dateString,w/2,margin+2*lineheight+paragraphSpacing);
	if (isPreview)
		fps=60
	ctx.fillText(fps+" fps @ "+w + " × "+h+" px "+audioInstruction,w/2,margin+3*lineheight+paragraphSpacing);

	ctx.font = fontsize - h*0.002 + "px IBM Plex Mono, monospace";
	ctx.fillText("#"+getMetronome().idx,margin,margin)
	ctx.fillText(getMetronome().act ? Math.round(getMetronome().bpm) + "bpm" : "Pause",w/4+margin/2,margin)

	let showMenu = !isPreview && document.getElementById("menu").matches('div:hover')
	ctx.fillText("[0-9]",margin,h-margin*0.8)
	ctx.fillText("[A-Z]",w/4+margin/2,h-margin*0.8)
	if (showMenu) {
		let offset = fontsize * 4.5
		let options = {
			"[0-9]": "View",
			"[+/-]": "Zoom",
			" ": " ",
			"[Click]": "Unmute",
			"[2xClk]": "1/all",
			"[Enter]": "",
		}

		let opts = Object.keys(options)
		for (let i = 0; i < opts.length; i++) {
			ctx.fillText(opts[i],margin,h-margin*0.8-lineheight-(opts.length-i)*lineheight)
			ctx.fillText(options[opts[i]],margin+offset,h-margin*0.8-lineheight-(opts.length-i)*lineheight)
		}

		offset = fontsize * 2.25
		options = {
			"[S]": "Save",
			"[V]": "Video",
			"[P]": "Postcard",
			" ": " ",
			"[R]": "Rearrange",
			"[M]": "Mute",
			"  ": " ",
			"[C]": "Hide cursor",
			"[A]": "Aspect ratio",			
			"[H]": "Hide UI",
		}
		
		opts = Object.keys(options)
		for (let i = 0; i < opts.length; i++) {
			ctx.fillText(opts[i],w/4+margin/2,h-margin*0.8-lineheight-(opts.length-i)*lineheight)
			ctx.fillText(options[opts[i]],w/4+margin/2+offset,h-margin*0.8-lineheight-(opts.length-i)*lineheight)
		}
	}

	ctx.fillText("P"+(time.getPart(e,bpm)-startPart + 1),w/2,h-margin*0.8)
	ctx.fillText("B"+((time.getBar(e,bpm)-startPart*16) % 16 + 1),3/4*w-margin/2,h-margin*0.8)
	ctx.fillText(glyphs[((time.get16th(e,bpm)+1) % 8+7)],w-margin,h-margin*0.8)
}


let generateLineShapes = (lineShapeCount) => {
	lineShapes = []
	
	for (let i = 0; i < lineShapeCount; i++) {
		let shape = {
			verts: [],
			visibleSegments: 10,
			repetition: rc([1,1,2,3,5]),
			offset: rc([5,10]),
			col: rc(currentPalette.cols)
		}

		let type = rc(["circle","connector","line"])
		if (i < 10)
			type = "circle"

		if (type === "circle") {
			let res = r() * 200 + 20
			let rad = r() * 500 + metronomeCount + 100
			let off = r() * 2 * Math.PI
			let z = (r()-0.5) * 800
			for (let j = 0; j < res; j++) {
				let xOff = 0
				let yOff = 0
				let x = Math.sin(j/res * 2 * Math.PI + off) * rad + xOff
				let y = Math.cos(j/res * 2 * Math.PI + off) * rad + yOff
				
				shape.verts.push([x,z,y])
			}
		} else if (type === "connector") {
			shape.repetition =  rc([1,1,2,3])
			let p1 = randomPointInGrid()
			let p2 = randomPointInGrid()
			let res = r() * 200 + 20

			for (let j = 0; j < res; j++) {
				let xOff = r() * (r() * 10)
				let yOff = r() * (r() * 10)
				let zOff = r() * (r() * 10)
				let x = util.lerp(p1[0], p2[0], j / res) + xOff
				let y = util.lerp(p1[1], p2[1], j / res) + yOff
				let z = util.lerp(p1[2], p2[2], j / res) + zOff
				
				shape.verts.push([x,y,z])
			} 

		} else if (type === "line") {
			shape.repetition =  rc([1,1,2])
			let p1 = randomPointInGrid()
			p1[1] = 0
			let res = r() * 200 + 20
			let z = 0
			shape.verts.push(p1)

			for (let j = 0; j < res; j++) {
				let angles = [Math.PI/4,-Math.PI/4, Math.PI/8, -Math.PI/8]
				let angle = rc(angles)
				let length = 200
				let xOff = 0
				let yOff = 0

				let x = Math.sin(angle) * length + xOff
				let y = Math.cos(angle) * length + yOff

				let offset = [x,z,y]

				shape.verts.push(util.vecAdd(shape.verts.at(-1), offset))
			} 
		}
		

		lineShapes.push(shape)
	}
}


let renderLineShapes = () => {
	for (let shape of lineShapes) {
		ctx.strokeStyle = shape.col
		ctx.lineWidth = 0.5 * res

		let segmentCount = shape.visibleSegments
		let segment = Math.floor(time.now() / 60) % (shape.verts.length + segmentCount * 3)
		segment -= segmentCount
		for (let i = segment; i < segment + segmentCount; i++) {
			if (shape.verts[i] && shape.verts[i+1]) {
				for (let j = 0; j < shape.repetition; j++)
					drawLine(util.vecAdd(shape.verts[i], [j*shape.offset,j*shape.offset,j*shape.offset]), util.vecAdd(shape.verts[i+1], [j*shape.offset,j*shape.offset,j*shape.offset]))	
			}
		}
	}
}

let renderFrame = () => {
	ctx.lineWidth = 1 * res
	ctx.strokeStyle = currentPalette.grdCol || currentPalette.txtCol

	let aspect = 1/2
	let y = Math.floor(Math.sqrt(metronomeCount * aspect))
	let x = Math.ceil(metronomeCount / y)

	let xSize  = x * 100 + 100 + metronomeCount * 0.1
	let ySize = y * 125 + 125 + metronomeCount * 0.1
	let yOffset = 100

	let v1 = [-xSize,ySize - yOffset,0]
	let v2 = [xSize,ySize - yOffset,0]
	let v3 = [-xSize,-ySize - yOffset,0]
	let v4 = [xSize,-ySize - yOffset,0]
	
	drawLine(v1,v2)
	drawLine(v3,v4)
	drawLine(v1,v3)
	drawLine(v2,v4)
}


let render = () => {
	cam.animate(animationStart, animationDuration)
	if (show.grid)
		renderGrid()
	if (show.connectors)
		renderConnectors();
	if (show.flower)
		renderFlowers();
	if (show.frame)
		renderFrame();
	if (show.shapes)
		renderLineShapes();

	for (let metronome of metronomes) {
		if (metronome.vis || zoomedIn && getMetronome().idx == metronome.idx)
			renderMetronome(metronome)
	}
	
	if (show.ui) {
		renderText();
		renderPosterGrid();
	}
}

let setMetronomeRngs = (base) => {
	for (let metronome of metronomes) {
		metronome.rng = prng(base + metronome.idx)
	}
}


let changePalette = (skipLineShapes) => {
	currentPalette = rc(palettes)
	if (params.get("p"))
		currentPalette = palettes[parseInt(params.get("p")) % palettes.length]
	currentPalette.bgCol = rc(currentPalette.bgCols)
	currentPalette.flowerColor = rc(currentPalette.cols)

	for (let metronome of metronomes) {
		metronome.col = currentPalette.cols[Math.floor(metronome.rng() * currentPalette.cols.length)]
		metronome.pco = currentPalette.cols[Math.floor(metronome.rng() * currentPalette.cols.length)]
		metronome.txc = metronome.pco
	}

	if (!skipLineShapes) {
		for (let shape of lineShapes) {
			shape.col = rc(currentPalette.cols)
		}
	}

	updateConnectors()
}

let mult = 0.8
let viewOffsets = {
	"gestures": 1.2 * mult,
	"3dgrid": 1 * mult,
	"blocks": 0.6 * mult,
	"cube": 0.7 * mult,
	"2dgrid": 2.4 * mult,
	"sphere": 1.1 * mult,
	"blend": 1.1 * mult
}

let possibleViews = {
	sculpt: (std, r) => [[0,100, (w/h) < 1.6 ? (h/w)*Math.cbrt(metronomeCount) * 1600 : (w/h)*Math.cbrt(metronomeCount) * 600], [0,0,0], std ? [0,0,0] : [0,0,0], [0,0,0]],
	front:  (std, r) => [[0,100, std ? 4000 : 2000 + Math.cbrt(metronomeCount) * 600 * viewOffsets[currentMode] * (1 + 1.0*(r() - 0.5))], [0,0,0], std ? [0,0,0] : [0,0,-2], [0,0,0]],
	right:  (std, r) => [[0,100, std ? 4000 : 2000 + Math.cbrt(metronomeCount) * 700 * viewOffsets[currentMode] * (1 + 1.0*(r() - 0.5))], std ? [0,Math.PI/2,0] : [0,Math.PI/2-r()*Math.PI/2,0], [0,0,0], std ? [0,0,0] : [0,1,0]],
	back:   (std, r) => [[0,100, std ? 4000 : 2000 + Math.cbrt(metronomeCount) * 600 * viewOffsets[currentMode] * (1 + 1.0*(r() - 0.5))], [0,Math.PI,0], [0,0,0], std ? [0,0,0] : [0,1,0]],
	left:   (std, r) => [[0,100, std ? 4000 : 2000 + Math.cbrt(metronomeCount) * 700 * viewOffsets[currentMode] * (1 + 1.0*(r() - 0.5))], std ? [0,1.5*Math.PI,0] : [0,1.5*Math.PI+r()*Math.PI/2,0], [0,0,0], std ? [0,0,0] : [0,1,0]],
	top:    (std, r) => [[0,0, std ? 4000 : 2000 + Math.cbrt(metronomeCount) * 600 * viewOffsets[currentMode] * (1 + 1.0*(r() - 0.5))], [0,0,Math.PI/2], std ? [0,0,0] : [0,0,-1], std ? [0,0,0] : [-1,0,0]],
	bottom: (std, r) => [[0,0, std ? 4000 : 2000 + Math.cbrt(metronomeCount) * 600 * viewOffsets[currentMode] * (1 + 1.0*(r() - 0.5))], [0,0,-Math.PI/2], std ? [0,0,0] : [0,0,2], std ? [0,0,0] : [1,0,0]],
	above:  (std, r) => [[0,100, std ? 4000 : 2000 + Math.cbrt(metronomeCount) * 400 * viewOffsets[currentMode] * (1 + 1.0*(r() - 0.5))], [Math.PI/8,Math.PI/4,Math.PI/4], [0,0,0], std ? [0,0,0] : [1,1,0]],
	below:  (std, r) => [[0,100, std ? 4000 : 2000 + Math.cbrt(metronomeCount) * 400 * viewOffsets[currentMode] * (1 + 1.0*(r() - 0.5))], [-Math.PI/8,Math.PI/4,-Math.PI/4], [0,0,0], std ? [0,0,0] : [-1,1,0]],
	other:  (std, r) => [[0,100, std ? 4000 : 2000 + Math.cbrt(metronomeCount) * 600 * viewOffsets[currentMode] * (1 + 1.0*(r() - 0.5))], [0,0,0.36*Math.PI], [0,0,0], std ? [0,0,0] : [2,2,-1]],
	auto:   (std, r) => [[(r()-0.5) * w/4,r() * h/4,2000 + Math.cbrt(metronomeCount) * 300 + r() * 1000], [rc([-Math.PI/64,0,Math.PI/64]),rc([-Math.PI/4,-Math.PI/8,0,Math.PI/8]),rc([-Math.PI/8,-Math.PI/16,0,Math.PI/16,Math.PI/8])], [0,0,1], [0,2,0]],
}

let setView = (view, animate = false, standardPos = false, rand = r) => {
	if (params.get("sculpture") || params.get("filter"))
		setCamProperties(animate, ...possibleViews["sculpt"](standardPos, rand))
	else	
		setCamProperties(animate, ...possibleViews[view](standardPos, rand))
}

let setPattern = (pattern) => {
	if (currentPattern == pattern)
		return

	doubleTime = rc([1,2])

	groups = []
	let groupCount = ri(1,5)
	let metsPerGroup = r() > .5 ? 1 : ri(2, Math.floor((metronomeCount / 2) / groupCount))
	
	for (let i = 0; i < groupCount; i++) {
		groups.push({
			mets: Array.from({length: metsPerGroup}, () => ri(1, metronomeCount)),
			bpm: bpm
		});
	}

	let arr
	if (pattern == "rg"){
		arr = Array.from({length: ri(2,6)}, () => rc(bpms))
	} else if (pattern == "sg") {
		groupCount = rc([Math.floor(Math.sqrt(metronomeCount / 2)), 3, Math.floor(Math.cbrt(metronomeCount / (10/16))), ri(2,10)])
		metsPerGroup = Math.ceil(metronomeCount / groupCount)
		let choice = rc([[0,0.5,0.66,1,1.33,2], [0,0.5,1,2], [0,0.5,0.66,1,1.33,1.5,2]])
		arr = Array.from({length: groupCount}, () => rc(choice))
	} else if (pattern == "all") {
		arr = rc([[0.5,0.66,1,1.33,2], [0.5,1,2], [0.5,0.66,1,1.33,1.5,2]])
	}

	for (let metronome of metronomes) {
			
		metronome.dir = undefined
		metronome.newBpm = true

		metronome.bpm = bpm
		metronome.act = false
		metronome.off = 0

		if (pattern == "random") {
			metronome.act = metronome.rng() > .5
			metronome.off = metronome.rng() * 500
			metronome.bpm = bpms[Math.floor(metronome.rng() * bpms.length)]
		} else if (pattern == "uniform") {
			metronome.act = true
			metronome.off = metronome.rng()*.5
			metronome.bpm = bpm * doubleTime
		} else if (pattern == "all") {
			metronome.act = true
			metronome.off = metronome.rng()*.5
			metronome.bpm = bpm * arr[Math.floor(metronome.rng() * arr.length)]
		} else if (pattern == "rg") {
			metronome.act = true
			metronome.off = metronome.rng()*.5
			metronome.bpm = arr[Math.floor(metronome.rng() * arr.length)]
		} else if (pattern == "sg") {
			metronome.bpm = bpm * arr[Math.floor((metronome.idx-1) / metsPerGroup) % groupCount]
			metronome.act = metronome.bpm !== 0
			metronome.off = metronome.rng()*.5
		} else if (pattern == "index") {
			metronome.act = true
			metronome.off = metronome.rng()*.5
			metronome.bpm = bpm * doubleTime + metronome.idx % 8
		} else if (pattern == "meteor") {
			metronome.act = false
			metronome.off = metronome.rng()*.5
			metronome.bpm = bpm * doubleTime
		} else if (pattern == "wave") {
			metronome.act = true
			metronome.off = metronome.pos[0] / 10 + metronome.rng()*.5
			metronome.bpm = Math.abs(metronome.pos[0] / 100 + 100)
		} else if (pattern == "ring") {
			metronome.act = true
			metronome.off = metronome.rng() * .5
			metronome.bpm = bpm * doubleTime
		} else if (pattern == "oscillate") {
			metronome.act = true
			metronome.off = metronome.idx
			metronome.bpm = bpm * doubleTime
		} else if (pattern == "oscillateY") {
			metronome.act = true
			metronome.off = metronome.idx
			metronome.bpm = bpm * doubleTime
		} else if (pattern == "half") {
			metronome.act = metronome.pos[0] >= 0
			metronome.off = metronome.idx + metronome.rng() * .5
			metronome.bpm = bpm * doubleTime
		} else if (pattern == "halfY") {
			metronome.act = metronome.pos[1] >= 0
			metronome.off = metronome.idx + metronome.rng() * .5
			metronome.bpm = bpm * doubleTime
		} else if (pattern == "groups") {
			metronome.off = metronome.rng() * .25
		} else if (pattern == "pause") {
			metronome.act = false
			metronome.off = 0
			metronome.bpm = bpm * doubleTime
		}
	}
}


let nextPart = (overridePart) => {
	currentPart = overridePart || time.getPart(currentTime, bpm)
	rr(currentPart)
	setMetronomeRngs(currentPart)

	generateGestures()
	changePalette(true)
	generateLineShapes(ri(5,15))
	rearrange()
}

let nextBar = (overrideBar) => {
	let currentBar = overrideBar || time.getBar(currentTime, bpm)
	rr(currentBar)
	setMetronomeRngs(currentBar)

	if (r() > .5) {
		if (currentPattern == -1)
			nextBar(currentBar-1)
		return
	}

	let newPattern = rc(possiblePatterns)
	if (params.get("pattern") && possiblePatterns.includes(params.get("pattern")))
		newPattern = params.get("pattern")

	if (newPattern !== currentPattern) {

		setPattern(newPattern)
		currentPattern = newPattern
	}
}

let nextBeat = (force, overrideBeat) => {
	let currentBeat = overrideBeat || time.getBeat(currentTime, bpm)
	rr(currentBeat)
	setMetronomeRngs(currentBeat)

	if (r() > .9) {
		if (force)
			nextBeat(force, currentBeat-1)
		return
	}

	if (currentPattern == "groups") {
		if (groups.length == 1) {
			groups[0].bpm = bpm * rc([1,2])
			groups[0].mets = Array.from({length: groups[0].mets.length}, () => ri(1, metronomeCount))
		} else {
			for (let i = 1; i < groups.length; i++) {
				groups[i].bpm  = bpm * rc([0.5,0.66,1,1.33,2])
				groups[i].mets = Array.from({length: groups[i].mets.length}, () => ri(1, metronomeCount))
			}
		}
	}
}

let handleTimeEvents = (n,t) => {
	if (time.nextPart(n,t,bpm)) {
		nextPart()
	}

	if (time.nextBar(n,t,bpm)) {
		nextBar()
	}

	if (time.nextBeat(n,t,bpm)) {
		nextBeat()
	}
}

let clear = () => {
	ctx.fillStyle = currentPalette.bgCol
	ctx.fillRect(0,0,w,h);
}

let loop = () => {
	let realTime = time.now()
	currentTime = realTime
	
	handleTimeEvents(realTime,lastLoop);
	lastLoop = realTime


	let curr = performance.now()
	let delta = curr - lastTime;

	if (realTime - startTime < 1000) {
		fps = Math.floor((fps + (frameCount - lastFrameCount) / ((realTime-startTime) / 1000)) / 2)
	}

	if (delta >= 1000) {
		fps = frameCount-lastFrameCount;
		lastFrameCount = frameCount
		lastTime = curr;
	}

	clear()

	let timeSincePartStart = realTime - time.getPart(realTime,bpm) * 16 * 4 * (60/bpm) * 1000
	
	globalRotationMatrix = util.getRotationMatrix(...util.vecAdd(cam.rot(),util.vecMul(cam.rotDelta(), timeSincePartStart/100000)))
	cam.renderPos(util.vecAdd(cam.pos(), util.vecMul(cam.posDelta(), timeSincePartStart/100)))	
	
	render()

	frameCount++;
	if (!(isPreview || isPostcard))
		requestAnimationFrame(loop)
}

function capturePreview() {
  console.info("###verse-preview-capture");
}


let reconfigure = () => {
	for (let m of metronomes) {
		m.vis = m.rng() < .15
	}

	if (r() > .33) {
		for (let m of metronomes) {
			m.vis = m.pos[2] == 0
		}
	}

	if (r() > .33) {
		for (let m of metronomes) {
			m.vis = m.pos[0] == 0
		}
	}

	generateConnectors();
}

let setCamProperties = (animate, pos, rot, posDelta, rotDelta) => {
	if (animate) {
		cam.newRot(rot)
		cam.newPos(pos)
		cam.newRotDelta(rotDelta)
		cam.newPosDelta(posDelta)
		animationStart = time.now()
	} else {
		cam.rot(rot)
		cam.pos(pos)
		cam.rotDelta(rotDelta)
		cam.posDelta(posDelta)
	}

}

let updateVisibilities = () => {
	if (!visibleMetronomes || visibleMetronomes.length == 0) {
		for (let m of metronomes) {
			m.pid = m.idx
			m.vis = true
		}
		metronomesFiltered = false
		return
	}

	metronomesFiltered = true
	let index = 1
	for (let m of metronomes) {
		m.vis = visibleMetronomes.includes(m.idx)
		if (m.vis) {
			m.pid = index
			index++
		}
	}
			
}

let rearrange = (animate, viewOnly, forceMode) => {

	if (zoomedIn)
		animate = false

	if (!viewOnly) {
		currentMode = forceMode || rc(positionModes)
		if (params.get("mode") && positionModes.includes(params.get("mode")))
			currentMode = params.get("mode")
		if (params.get("sculpture") || params.get("filter"))
			currentMode = "2dgrid"
		for (let metronome of metronomes) {
			if (animate) {
				metronome.oldPos = metronome.pos
				metronome.newPos = calculatePos(metronome,currentMode)
			} else {
				metronome.pos = calculatePos(metronome,currentMode)
				metronome.dst = util.dist([0,0,0], metronome.pos)
			}
		}
	}
	
	updateConnectors()

	if (params.get("view") && Object.keys(possibleViews).includes(params.get("view"))) {
		setView(params.get("view"), animate)
	} else {
		let allowedViews = ["front","right","above","below","auto","other","front","right","above","below","auto","other","front","right","above","below","auto","other","top","bottom"]
		if (currentMode == "2dgrid")
			allowedViews = ["front","auto","other","above","below"]
		else if (currentMode == "blocks" || currentMode == "3dgrid")
			allowedViews = ["front","above","below","auto","other"]
		
		if (params.get("sculpture") || params.get("filter"))
			allowedViews = ["front"]

		if (isPreview || isBeforeMint || r() > .2)
			setView(allowedViews[Math.floor(rh() * allowedViews.length)], animate, false, rh)
		else
			setView(rc(allowedViews), animate)
	}
	

	if (zoomedIn) {
		camBackup.pos = cam.pos()
		camBackup.rot = cam.rot()
		camBackup.rotDelta = cam.rotDelta()
		camBackup.posDelta = cam.posDelta()
		let met = getMetronome()
		cam.pos([-met.pos[0], -met.pos[1] + 90, -met.pos[2] + 400])
		cam.renderPos(cam.newPos())
		cam.rot([0,0,0])
		cam.rotDelta([0,0,0])
		cam.posDelta([0,0,0])
	}

	if (animate)
		animationStart = time.now()
}

let record = () => {
    document.getElementById("rec").classList.toggle("recording");
    if (isRecording) isRecording=false,stopRecording();
    else isRecording=true,startRecording();
}

let startRecording = () => {
		let canvasStream = c.captureStream();
    let audioStream = audio.captureStream();
    let finalStream = new MediaStream([...canvasStream.getTracks('video'), ...audioStream.getTracks('audio')]);
    chunks = []

    recorder = new MediaRecorder(finalStream, {mimeType: "video/webm", videoBitsPerSecond: 1920 * 1080 * 60});
    recorder.ondataavailable = e => chunks.push(e.data);
    recorder.start()
    recorder.onstop = e => exportVid(new Blob(chunks, {type: "video/webm"}));
}

let exportVid = (blob) => {
  let url = URL.createObjectURL(blob);
  let a = document.createElement('a');
  a.download = getTitle()+".webm";
  a.href = url;
  a.click();
  URL.revokeObjectURL(url);
}

let stopRecording = () => {
	recorder.stop()
}

let toggleRecording = function() {
	audio.playPause()
	if (!isRecording) {
		audio.playPause();
	}
	record();
}

let getTitle = () => {
	let title = "Symphony for "+metronomes.length+" Metronome";
	if (metronomes.length > 1)
		title += "s"
	return title
}

let getFullTitle = () => {
	return "Andreas Rau, "+getTitle()+" (2025)";
}

let save = () => {
	let l = document.createElement('a')
	l.download = `Metronomes.png`;
	l.href = c.toDataURL('image/png').replace('image/png','application/octet-stream');
	l.click();
}

let savePostcard = () => {
	let currentAspectRatio = aspectRatio
	let wasShowUi = show.ui
	show.ui = false
	if (zoomedIn) {
		zoomedIn = false
		cam.pos(camBackup.pos)
		cam.rot(camBackup.rot)
		cam.rotDelta(camBackup.rotDelta)
		cam.posDelta(camBackup.posDelta)
	}
	let sizeX = 1880
	let sizeY = 2800
	let margin = 70
	let xmargin = 110
	let ymargin = 2200
	aspectRatio = [sizeX,sizeY]
	rs()
	let gridCnv = document.createElement("canvas")
	let gridCtx = gridCnv.getContext('2d');
	let gridW = 6000
	let gridH = 6000
	gridCnv.width  = gridW
	gridCnv.height = gridH
	p = currentPalette
	gridCtx.fillStyle = "#fff"
	let whiteBg = currentPalette.bgCol === palettes[5].bgCol
	if (whiteBg)
		currentPalette.bgCol = hexToP3("#F3F1EE")
	gridCtx.fillRect(0,0,gridW,gridH)
	isPostcard = true
	for (let y = 0; y < 1; y++) {
		for (let x = 0; x < 3; x++) {
			currentPalette = p
			let viewArray = currentMode == "2dgrid" ? ["front","other","above"] : ["front","top","above"]
			params.set("view", viewArray[x+y])
			rearrange(false,true)
			loop()

			gridCtx.fillStyle = "#000"
			let fontsize = 72
			gridCtx.font = fontsize + "px IBM Plex Mono, monospace";
			gridCtx.textAlign = "center"
			gridCtx.fillText(getFullTitle(),gridW/2,gridH - 196)
			gridCtx.drawImage(c, x * (sizeX + margin) + xmargin, y * (sizeY + margin) + ymargin, sizeX, sizeY)
		}
	}
	isPostcard = false
	let l = document.createElement('a')
	l.download = getFullTitle()+".png";
	l.href = gridCnv.toDataURL('image/png').replace('image/png','application/octet-stream');
	l.click();

	if (whiteBg)
		currentPalette.bgCol = hexToP3("#fff")
	aspectRatio = currentAspectRatio
	res=3
	show.ui = wasShowUi
	rs()
}


///////////////////////////////////////////////////////////////////////////////
// INTERACTION
///////////////////////////////////////////////////////////////////////////////


let handleSwipe = () => {
	const swipeDistance = touchEndX - touchStartX;
  const minSwipeDistance = 50;

  if (swipeDistance > minSwipeDistance) {
    previousMet()
  } else if (swipeDistance < -minSwipeDistance) {
    nextMet()
  }
}

function onMouseDown(event) {
    isDragging = true;
    isRightClick = event.button === 2
    lastMouseX = event.clientX;
    lastMouseY = event.clientY;
}

window.addEventListener('contextmenu', function(e) {
  e.preventDefault();
});

let checkDrag = (event) => {
	if (isDragging) {
      let deltaX = event.clientX - lastMouseX;
      let deltaY = event.clientY - lastMouseY;

      if (isRightClick) {
      	let currentPos = cam.pos()
      	cam.pos([currentPos[0] + deltaX, currentPos[1] + deltaY, currentPos[2]])
      } else {
      	let currentRot = cam.rot()
      	//cam rotation
      	cam.rot([currentRot[0], currentRot[1] - deltaX * 0.005, currentRot[2] + deltaY * 0.005])

      }
      lastMouseX = event.clientX;
      lastMouseY = event.clientY;
  }
}

function onMouseMove(event) {
    checkDrag(event)
}

function onMouseUp() {
    isDragging = false;
    isRightClick = false;
}

let getDistance = (touch1, touch2) => {
  const dx = touch1.clientX - touch2.clientX;
  const dy = touch1.clientY - touch2.clientY;
  return Math.sqrt(dx * dx + dy * dy);
}

let touchStartX = 0;
let touchEndX = 0;

let onTouchStart = (e) => {
	touchStartX = event.changedTouches[0].screenX;
	if (e.touches.length === 2) {
		lastTouchDistance = getDistance(e.touches[0], e.touches[1]);
	}
}

let onTouchMove = (e) => {
	if (e.touches.length === 2) {
		e.preventDefault();
		let newDistance = getDistance(e.touches[0], e.touches[1]);
		let zoomFactor = 1 + (newDistance - lastTouchDistance);
		cam.setZ(cam.getZ() + (1 - zoomFactor * cam.getZ() / 500))
		lastTouchDistance = newDistance;
	} 
}

let onWheel = (e) => {
	if (e.ctrlKey || Math.abs(e.deltaZ) > 0) {
		e.preventDefault();
		let zoomFactor = e.deltaY < 0 ? -40 : 40;
		cam.setZ(cam.getZ() + zoomFactor * cam.getZ() / 2000)
	}
}

let focus = () => {
	let met = getMetronome()
	cam.pos([-met.pos[0], -met.pos[1] + 90, -met.pos[2] + 400])
	cam.renderPos(cam.pos())
}

let toggleZoom = () => {
	zoomedIn = !zoomedIn
	if (zoomedIn) {
		camBackup.pos = cam.pos()
		camBackup.rot = cam.rot()
		camBackup.rotDelta = cam.rotDelta()
		camBackup.posDelta = cam.posDelta()
		let met = getMetronome()
		cam.newPos([-met.pos[0], -met.pos[1] + 90, -met.pos[2] + 400])
		cam.renderPos(cam.newPos())
		cam.newRot([0,0,0])
		cam.newRotDelta([0,0,0])
		cam.newPosDelta([0,0,0])
		animationStart = time.now()
	} else {
		cam.newPos(camBackup.pos)
		cam.newRot(camBackup.rot)
		cam.newRotDelta(camBackup.rotDelta)
		cam.newPosDelta(camBackup.posDelta)
		animationStart = time.now()
	}
}

let lastTapTime = 0;
let onTouchEnd = (e) => {
	if (event.changedTouches.length === 1) {
		touchEndX = event.changedTouches[0].screenX;
  	handleSwipe();	
	}
}

let lastClickTime = 0;
let onClick = (e) => {
	const currentTime = new Date();
  const timeSinceLastTap = currentTime - lastClickTime;

  if (timeSinceLastTap < 300 && timeSinceLastTap > 0) {
    e.preventDefault();
    lastClickTime = 0;
    toggleZoom()
  } else {
    lastClickTime = currentTime;
  }
}

let onPointerUp = (e) => {
	if (audio.isMuted())
		audio.mute()
	audio.click()
	if (e.target.dataset.event)
		dispatchEvent(new KeyboardEvent('keydown', {'key': e.target.dataset.event}))
}

let onMessage = (e) => {
  const data = e.data;
  if (data.target !== 'metronomes')
  	return

  if (data.visibleMetronomes) {
  	visibleMetronomes = data.visibleMetronomes
  	updateVisibilities()
  	metronomeCount = visibleMetronomes.length
  	generateConnectors()
  	params.set("filter","1")
  	rearrange(true)
  	show.grid = false
  	show.flower = false
  } else if (visibleMetronomes && visibleMetronomes.length>0) {
  	visibleMetronomes = undefined
  	metronomeCount = metronomes.length
  	updateVisibilities()
  	generateConnectors()
  	params.set("filter","")
  	rearrange(true)	
  	show.grid = true
  	show.flower = true
  }

  if (data.collectorData) {
  	collectorData = data.collectorData
  }

  if (data.displayCollectors) {
  	displayCollectors = data.displayCollectors
  }

  if (data.solo) {
  	params.set("solo",data.solo)
  } else {
  	params.set("solo","")
  }

}

let previousMet = () => {
	currentIteration = (getMetronome().idx-1) % metronomeCount
	if (currentIteration == 0)
		currentIteration = metronomeCount
	params.set("id",currentIteration)
	if (zoomedIn)
		focus()
}

let nextMet = () => {
	currentIteration = (getMetronome().idx+1) % metronomeCount
	if (currentIteration == 0)
		currentIteration = metronomeCount
	params.set("id",currentIteration)
	if (zoomedIn)
		focus()
}

document.addEventListener("mousedown", onMouseDown);
document.addEventListener("mousemove", onMouseMove);
document.addEventListener("mouseup", onMouseUp);
document.addEventListener("touchend", onTouchEnd);
document.addEventListener("click", onClick);
document.addEventListener("pointerup", onPointerUp);
document.addEventListener("touchstart", onTouchStart, {passive: false});
document.addEventListener("touchmove", onTouchMove, {passive: false});
document.addEventListener("wheel", onWheel, {passive: false});
window.addEventListener('message', onMessage);

onkeydown = (e) => {
	if (e.key == "s") {
		save()
	} else if (e.key == "m") {
		audio.mute();
	} else if (e.key == "ArrowLeft") {
		previousMet()
	} else if (e.key == "ArrowRight") {
		nextMet()
	} else if (e.key == "Enter") {
		toggleZoom()
	} else if (e.keyCode == 48 || e.key == "0") {
		setView("auto", true, !e.shiftKey)
	} else if (e.keyCode == 49) {
		setView("front", true, !e.shiftKey)
	} else if (e.keyCode == 50) {
		setView("right", true, !e.shiftKey)
	} else if (e.keyCode == 51) {
		setView("back", true, !e.shiftKey)
	} else if (e.keyCode == 52) {
		setView("left", true, !e.shiftKey)
	} else if (e.keyCode == 53) {
		setView("top", true, !e.shiftKey)
	} else if (e.keyCode == 54) {
		setView("bottom", true, !e.shiftKey)
	} else if (e.keyCode == 55) {
		setView("above", true, !e.shiftKey)
	} else if (e.keyCode == 56) {
		setView("below", true, !e.shiftKey)
	} else if (e.keyCode == 57) {
		setView("other", true, !e.shiftKey)
	} else if (e.key == "r") {
		if (!e.metaKey)
			rearrange(true)
	} else if (e.key == "p") {
		savePostcard()
	} else if (e.key == "v") {
		toggleRecording()
	} else if (e.key == "a") {
		let currentIndex = possibleAspectRatios.findIndex((a) => a.length ? a[0] == aspectRatio[0] && a[1] == aspectRatio[1] : a == aspectRatio)
		aspectRatio = possibleAspectRatios[(currentIndex + 1) % possibleAspectRatios.length]
		rs()
	} else if (e.key == "-") {
		let pos = cam.pos().slice()
		pos[2] *= 2
		cam.newPos(pos)
		animationStart = time.now()
	} else if (e.key == "+") {
		let pos = cam.pos().slice()
		pos[2] *= 0.5
		cam.newPos(pos)
		animationStart = time.now()
	} else if (e.key == "h") {
		show.ui = !show.ui
	} else if (e.key == "g") {
		show.grid = !show.grid
	} else if (e.key == "f") {
		show.frame = !show.frame
	} else if (e.key == "c") {
		document.body.style.cursor = "none"
	} else if (e.key == "k") {
		show.connectors = !show.connectors
	} else if (e.key == "k") {
		show.connectors = !show.connectors
	} else if (e.key == "j") {
		show.flower = !show.flower
	} else if (e.key == "l") {
		show.shapes = !show.shapes
	} else if (e.key == "i") {
		show.text = !show.text
	} else if (e.key == "x") {
		if (res == 3)
			res = 6
		else
			res = 3
	} else if (e.key == "t") {
		changePalette()
	} else if (e.key == "u") {
		show.collector = !show.collector
	} 
}


///////////////////////////////////////////////////////////////////////////////
// SETUP
///////////////////////////////////////////////////////////////////////////////

const font = new FontFace('IBM Plex Mono', 'url(./IBMPlexMono-Regular-Latin1.woff2)');

font.load().then(function(loadedFont) {
  document.fonts.add(loadedFont);

  rs();
	onresize = rs;

	if (supportsP3())
		convertPalettes()

	audio.playPause();

	generateMetronomes()
	generateConnectors()

	nextPart()
	nextBar()
	nextBeat(true)

	if (isBeforeMint) {
		rr(hash)
		changePalette()
		rearrange(false,false)
	}

	if (isPreview) {
		aspectRatio = [1500,2000]
		show.ui = false
		
		rs()
		rr(hash)
		changePalette()
		rearrange(false,false)
		loop()
		capturePreview()
	} else {
		requestAnimationFrame(loop);
	}
})