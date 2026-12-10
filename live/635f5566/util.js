let cos = Math.cos
let sin = Math.sin
let PI = Math.PI

export let lerp = (start, end, t) => {
  return start * (1 - t) + end * t;
}

export let clamp = (num, min, max) => {
	return Math.min(Math.max(num, min), max)
}

export let degToRad = (d) => {
	return d * PI / 180.
}

export let radToDeg = (r) => {
	return r * 180 / PI
}

export let vecAdd = (v1, v2) => {
	return [v1[0] + v2[0], v1[1] + v2[1], v1[2] + v2[2]]
}

export let vecSub = (v1, v2) => {
	return [v1[0] - v2[0], v1[1] - v2[1], v1[2] - v2[2]]
}

export let vecMul = (v, t) => {
	return [v[0] * t, v[1] * t, v[2] * t]
}

export let rotate = (v, rot) => {
	// rotating around [0,0,0]
	return vecMatMul3x3(v, rot);
}

export let lerpVertex = (v1,v2,t) => {
	return [
		lerp(v1[0],v2[0],t),
		lerp(v1[1],v2[1],t),
		lerp(v1[2],v2[2],t),
	]
}

export let dist = (v1,v2) => {
	return Math.sqrt(
		Math.pow(v2[0] - v1[0], 2) +
		Math.pow(v2[1] - v1[1], 2) +
		Math.pow(v2[2] - v1[2], 2)
  );
}

export let toUnitVector = ([x, y, z]) => {
	let magnitude = Math.sqrt(x * x + y * y + z * z);
	if (magnitude === 0)
		return [1,1,1]
	return [x / magnitude, y / magnitude, z / magnitude];
}

export let map = function(n, start1, stop1, start2, stop2) {
  return ((n-start1)/(stop1-start1))*(stop2-start2)+start2;
}

export let noise2d = (x,y) => {
	return (Math.sin(4 * x) * Math.cos(5 * y) + 1) / 2;
}

export let hexToRgb = (hex) => {
  if (hex.length == 4) {
    hex = hex + hex.slice(1);
  }
  let result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return result ? {
    r: parseInt(result[1], 16),
    g: parseInt(result[2], 16),
    b: parseInt(result[3], 16)
  } : null;
}

export let colToRgb = (col) => {
	if (col[0] == "#")
		return hexToRgb(col);

	let result = /^RGB\((\d+),(\d+),(\d+)\)$/.exec(col);
	return result ? {
		r: parseInt(result[1]),
		g: parseInt(result[2]),
		b: parseInt(result[3]),
	} : null
}

export let clampToGl = (c) => [c.r/255, c.g/255, c.b/255];

export let paletteToRgb = (palette) => {
	let res = []
	for (let i = 0; i < palette.length; i++) {
		res.push(...clampToGl(colToRgb(palette[i])))
	}
	return res
}

export let getRotationMatrix = (yaw,pitch,roll) => {
	return [
		[cos(yaw) * cos(pitch), cos(yaw) * sin(pitch) * sin(roll) - sin(yaw) * cos(roll), cos(yaw) * sin(pitch) * cos(roll) + sin(yaw) * sin(roll)],
		[sin(yaw) * cos(pitch), sin(yaw) * sin(pitch) * sin(roll) + cos(yaw) * cos(roll), sin(yaw) * sin(pitch) * cos(roll) - cos(yaw) * sin(roll)],
		[-sin(pitch), cos(pitch) * sin(roll), cos(pitch) * cos(roll)]
	];
}

// 4x4 vector matrix multiplication
export let vecMatMul4x4 = (v, m) => {
  let tmp = [0.0, 0.0, 0.0, 0.0];
  tmp[0] = v[0]*m[0][0] + v[1]*m[0][1] + v[2]*m[0][2] + v[3]*m[0][3];
  tmp[1] = v[0]*m[1][0] + v[1]*m[1][1] + v[2]*m[1][2] + v[3]*m[1][3];
  tmp[2] = v[0]*m[2][0] + v[1]*m[2][1] + v[2]*m[2][2] + v[3]*m[2][3];
  tmp[3] = v[0]*m[3][0] + v[1]*m[3][1] + v[2]*m[3][2] + v[3]*m[3][3];
  return tmp;
}

// 3x3 vector matrix multiplication
export let vecMatMul3x3 = (v, m) => {
  let tmp = [0.0, 0.0, 0.0];
  
  tmp[0] = v[0]*m[0][0] + v[1]*m[0][1] + v[2]*m[0][2];
  tmp[1] = v[0]*m[1][0] + v[1]*m[1][1] + v[2]*m[1][2];
  tmp[2] = v[0]*m[2][0] + v[1]*m[2][1] + v[2]*m[2][2];
  
  return tmp;
}