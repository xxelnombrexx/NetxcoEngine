// Nextco Engine — oclusión horneada en la CPU (v3.10), dentro de un Worker.
//
// La versión anterior le pedía a la GPU miles de imágenes diminutas y las leía de
// vuelta píxel a píxel. En una GPU de mosaicos (todas las de celular) cada lectura
// obliga a terminar TODO lo pendiente y esperar: miles de frenazos seguidos. Aquí
// la GPU no participa: el nivel se convierte en una rejilla de cubitos llenos o
// vacíos, y desde cada celda se lanzan rayos a cada objeto. Si algún rayo llega
// sin tocar un cubito lleno, el objeto se ve desde esa celda.
//
// Va en un Worker para que el hilo principal (la interfaz y el dibujo) no se
// congele: en un celular con 2 núcleos grandes y 6 chicos, esto corre en otro.

self.onmessage = (ev) => {
  const { tris, cajas, puntos, inicio, min, dims, celda, vox } = ev.data;
  const t0 = performance.now();

  // ---- rejilla de ocupación: solo con los objetos que tapan (opacos y grandes)
  const ext = [dims[0] * celda, dims[1] * celda, dims[2] * celda];
  const nx = Math.max(1, Math.ceil(ext[0] / vox)), ny = Math.max(1, Math.ceil(ext[1] / vox)), nz = Math.max(1, Math.ceil(ext[2] / vox));
  const ocupa = new Uint8Array(nx * ny * nz);
  const marcar = (x, y, z) => {
    const ix = Math.floor((x - min[0]) / vox), iy = Math.floor((y - min[1]) / vox), iz = Math.floor((z - min[2]) / vox);
    if (ix >= 0 && iy >= 0 && iz >= 0 && ix < nx && iy < ny && iz < nz) ocupa[(iy * nz + iz) * nx + ix] = 1;
  };
  for (let t = 0; t < tris.length; t += 9) {
    const ax = tris[t], ay = tris[t + 1], az = tris[t + 2], bx = tris[t + 3], by = tris[t + 4], bz = tris[t + 5], cx = tris[t + 6], cy = tris[t + 7], cz = tris[t + 8];
    const L = Math.max(Math.hypot(bx - ax, by - ay, bz - az), Math.hypot(cx - bx, cy - by, cz - bz), Math.hypot(ax - cx, ay - cy, az - cz));
    const n = Math.min(48, Math.max(1, Math.ceil(L / (vox * 0.7))));
    for (let u = 0; u <= n; u++) for (let v = 0; u + v <= n; v++) {
      const w = n - u - v;
      marcar((ax * u + bx * v + cx * w) / n, (ay * u + by * v + cy * w) / n, (az * u + bz * v + cz * w) / n);
    }
  }
  const lleno = (x, y, z) => {
    const ix = Math.floor((x - min[0]) / vox), iy = Math.floor((y - min[1]) / vox), iz = Math.floor((z - min[2]) / vox);
    if (ix < 0 || iy < 0 || iz < 0 || ix >= nx || iy >= ny || iz >= nz) return false;
    return ocupa[(iy * nz + iz) * nx + ix] === 1;
  };

  // ---- ¿el segmento llega hasta un punto de la superficie del objeto?
  // Se para un poco ANTES del punto: el cubito donde está ese punto es la propia
  // superficie del objeto y no puede taparse a sí misma.
  const nObj = cajas.length / 6;
  const libre = (px, py, pz, qx, qy, qz) => {
    const dx = qx - px, dy = qy - py, dz = qz - pz;
    const L = Math.hypot(dx, dy, dz), util = L - vox * 1.6;
    if (util <= 0) return true;
    const pasos = Math.ceil(util / (vox * 0.5));
    const k = util / L;
    for (let i = 1; i <= pasos; i++) {
      const f = (i / pasos) * k;
      if (lleno(px + dx * f, py + dy * f, pz + dz * f)) return false;
    }
    return true;
  };
  // puntos de mira de cada objeto: puntos REALES de su superficie (los manda el
  // hilo principal). Una caja no sirve: un grupo de faroles repartidos por todo
  // un patio tiene una caja enorme que por dentro es puro aire.
  const mira = [];
  for (let o = 0; o < nObj; o++) {
    const pts = [];
    for (let i = inicio[o]; i < inicio[o + 1]; i++) pts.push([puntos[i * 3], puntos[i * 3 + 1], puntos[i * 3 + 2]]);
    mira.push(pts);
  }
  // Puntos de muestra cada ~2 m DENTRO de la celda. Con solo el centro y las
  // esquinas se escapaban las vistas por una puerta o una ventana: lo que se ve
  // desde una zona no es lo que se ve desde nueve puntos sueltos de ella.
  const porEje = Math.max(2, Math.min(5, Math.ceil(celda / 2)));
  const OFF = [];
  for (let a = 0; a < porEje; a++) for (let b = 0; b < porEje; b++) for (let c = 0; c < porEje; c++)
    OFF.push([(a + 0.5) / porEje - 0.5, (b + 0.5) / porEje - 0.5, (c + 0.5) / porEje - 0.5]);
  const dentro = (o, x, y, z) => { const b = o * 6, m = vox; return x >= cajas[b] - m && y >= cajas[b + 1] - m && z >= cajas[b + 2] - m && x <= cajas[b + 3] + m && y <= cajas[b + 4] + m && z <= cajas[b + 5] + m; };

  const celdas = {};
  const total = dims[0] * dims[1] * dims[2];
  let hechas = 0, llenas = 0, rayos = 0, enterradas = 0;
  for (let iy = 0; iy < dims[1]; iy++) for (let iz = 0; iz < dims[2]; iz++) for (let ix = 0; ix < dims[0]; ix++) {
    const idc = (iy * dims[2] + iz) * dims[0] + ix;
    // puntos de muestra de la celda que NO caen dentro de algo sólido
    const muestras = [];
    for (const o of OFF) {
      const x = min[0] + (ix + 0.5 + o[0]) * celda, y = min[1] + (iy + 0.5 + o[1]) * celda, z = min[2] + (iz + 0.5 + o[2]) * celda;
      if (lleno(x, y, z)) { enterradas++; continue; }
      muestras.push([x, y, z]);
    }
    const vistos = [];
    if (muestras.length) {
      for (let o = 0; o < nObj; o++) {
        let ve = false;
        for (const m of muestras) {
          if (dentro(o, m[0], m[1], m[2])) { ve = true; break; }
          for (const q of mira[o]) { rayos++; if (libre(m[0], m[1], m[2], q[0], q[1], q[2])) { ve = true; break; } }
          if (ve) break;
        }
        if (ve) vistos.push(o);
      }
    }
    if (vistos.length) { celdas[idc] = vistos; llenas++; }
    hechas++;
    if ((hechas & 7) === 0) self.postMessage({ progreso: [hechas, total] });
  }
  self.postMessage({ listo: true, celdas, stats: { celdas: total, conDatos: llenas, rayos, enterradas, rejilla: [nx, ny, nz], ms: Math.round(performance.now() - t0) } });
};
