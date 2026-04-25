

let riskLevel      = "LOW";
const defenseStack = [];
let mstHintActive  = false;
let mstEdges       = [];
let attackRunning  = false;
let attackTimeout  = null;


const canvas = document.getElementById('networkCanvas');
const ctx    = canvas.getContext('2d');

function resizeCanvas() {
  const panel   = document.getElementById('networkPanel');
  canvas.width  = panel.clientWidth - 20;
  canvas.height = Math.round(canvas.width * 0.62);
  render();
}


const nodesDef = [
  { id:0,  label:'HQ Server',     fx:0.50, fy:0.07, status:'safe',     weight:10 },
  { id:1,  label:'Firewall A',    fx:0.25, fy:0.22, status:'safe',     weight:7  },
  { id:2,  label:'Firewall B',    fx:0.75, fy:0.22, status:'safe',     weight:7  },
  { id:3,  label:'Web Server',    fx:0.12, fy:0.42, status:'safe',     weight:5  },
  { id:4,  label:'DB Server',     fx:0.35, fy:0.42, status:'safe',     weight:5  },
  { id:5,  label:'Mail Server',   fx:0.62, fy:0.42, status:'safe',     weight:5  },
  { id:6,  label:'DNS Server',    fx:0.85, fy:0.42, status:'safe',     weight:5  },
  { id:7,  label:'Workstation 1', fx:0.07, fy:0.63, status:'safe',     weight:3  },
  { id:8,  label:'Workstation 2', fx:0.25, fy:0.63, status:'safe',     weight:3  },
  { id:9,  label:'Backup Server', fx:0.44, fy:0.63, status:'safe',     weight:3  },
  { id:10, label:'Workstation 3', fx:0.62, fy:0.63, status:'safe',     weight:3  },
  { id:11, label:'Workstation 4', fx:0.82, fy:0.63, status:'safe',     weight:3  },
  { id:12, label:'IoT Device A',  fx:0.10, fy:0.86, status:'safe',     weight:1  },
  { id:13, label:'IoT Device B',  fx:0.35, fy:0.86, status:'safe',     weight:1  },
  { id:14, label:'Entry Point A', fx:0.60, fy:0.86, status:'infected', weight:1  },
  { id:15, label:'Entry Point B', fx:0.82, fy:0.86, status:'infected', weight:1  },
];

let nodes = nodesDef.map(n => ({ ...n }));
let attackingNodeId = null;

function getPos(n) {
  return {
    x: Math.round(n.fx * canvas.width),
    y: Math.round(n.fy * canvas.height),
  };
}


const adjacencyList = {
  0:  [1, 2],
  1:  [0, 3, 4],
  2:  [0, 5, 6],
  3:  [1, 7, 8],
  4:  [1, 8, 9],
  5:  [2, 9, 10],
  6:  [2, 10, 11],
  7:  [3, 12],
  8:  [3, 4, 13],
  9:  [4, 5, 13],
  10: [5, 6, 14],
  11: [6, 15],
  12: [7],
  13: [8, 9],
  14: [10],
  15: [11],
};


function isShielded(id) {
  return nodes[id].status === 'defended' || nodes[id].status === 'cascaded';
}

function edgeWeight(a, b) { return nodes[a].weight + nodes[b].weight; }


function applyCascade(nodeId) {
  const cascaded = [];
  adjacencyList[nodeId].forEach(nid => {
    // Only cascade safe nodes (don't override defended/infected)
    if (nodes[nid].status === 'safe') {
      nodes[nid].status = 'cascaded';
      cascaded.push(nid);
      addLog(`  ↳ Cascade shield → ${nodes[nid].label}`, 'cascade');
    }
  });
  return cascaded;
}

function defendNode(nodeId) {
  const s = nodes[nodeId].status;
  if (s !== 'safe' && s !== 'cascaded') return;

  nodes[nodeId].status = 'defended';
  const cascaded = applyCascade(nodeId);

  defenseStack.push({ id: nodeId, cascaded });
  addLog(`🛡 Defended: ${nodes[nodeId].label} — ${cascaded.length} cascade shields activated`, 'info');
  render();
}


function undoDefense() {
  if (defenseStack.length === 0) {
    addLog('Action Stack empty — nothing to rollback', 'warn');
    return;
  }
  const last = defenseStack.pop();
  nodes[last.id].status = 'safe';

  
  last.cascaded.forEach(cid => {
    const stillCovered = adjacencyList[cid].some(
      nid => nid !== last.id && nodes[nid].status === 'defended'
    );
    if (!stillCovered && nodes[cid].status === 'cascaded') {
      nodes[cid].status = 'safe';
    }
  });

  addLog(`↩ Rollback: ${nodes[last.id].label} defence removed`, 'warn');
  render();
}


function addLog(msg, type = '') {
  const c = document.getElementById('logs');
  const p = document.createElement('p');
  if (type) p.classList.add(`log-${type}`);
  p.textContent = `[${new Date().toLocaleTimeString()}] ${msg}`;
  c.prepend(p);
  while (c.children.length > 80) c.removeChild(c.lastChild);
}


function updateMetrics() {
  const total    = nodes.length;
  const infected = nodes.filter(n => n.status === 'infected').length;
  const defended = nodes.filter(n => n.status === 'defended').length;
  const cascaded = nodes.filter(n => n.status === 'cascaded').length;
  const safe     = nodes.filter(n => n.status === 'safe').length;

  riskLevel = infected <= 2 ? "LOW" : infected < 6 ? "MEDIUM" : "HIGH";

  const rl = document.getElementById('riskLabel');
  rl.textContent = riskLevel;
  rl.className   = riskLevel;

  const detRate = Math.round(((defended + cascaded) / total) * 100);
  document.getElementById('detectionRate').textContent = detRate + '%';
  document.getElementById('detectionBar').style.width  = detRate + '%';

  const integ = Math.round(((safe + defended + cascaded) / total) * 100);
  document.getElementById('integrity').textContent    = integ + '%';
  document.getElementById('integrityBar').style.width = integ + '%';

  document.getElementById('activeThreats').textContent  = infected;
  document.getElementById('protectedNodes').textContent = defended;
  document.getElementById('cascadedNodes').textContent  = cascaded;
  document.getElementById('mstStatus').textContent      = mstHintActive ? 'ON' : 'OFF';

  const atkEl = document.getElementById('attackStatus');
  atkEl.textContent = attackRunning ? 'YES' : 'NO';
  atkEl.className   = attackRunning ? 'danger' : '';

  const stackEl = document.getElementById('stackDisplay');
  stackEl.textContent = defenseStack.length === 0
    ? 'Action Stack: [ empty ]'
    : `Stack: [ ${defenseStack.slice(-4).map(e => nodes[e.id].label).join(' › ')} ]`;

  const msgEl = document.getElementById('gameMessage');
  if (nodes[0].status === 'infected') {
    msgEl.textContent = '⚠ CRITICAL: HQ SERVER COMPROMISED';
    msgEl.style.color = 'var(--red)';
  } else if (attackRunning) {
    msgEl.textContent = '⚡ ATTACK IN PROGRESS — Click nodes to defend!';
    msgEl.style.color = 'var(--orange)';
  } else if (infected === 0) {
    msgEl.textContent = '✔ Network Secure';
    msgEl.style.color = 'var(--green)';
  } else {
    msgEl.textContent = '';
  }
}


const NODE_R = 22;
let pulseT = 0;

function nodeColor(status) {
  return status === 'safe'     ? '#00ff88'
       : status === 'infected' ? '#ff3344'
       : status === 'defended' ? '#33aaff'
       : status === 'cascaded' ? '#cc88ff'
       : '#888';
}

function drawEdges() {
  for (const sid in adjacencyList) {
    const from = getPos(nodes[+sid]);
    adjacencyList[+sid].forEach(tid => {
      const isMST = mstHintActive && mstEdges.some(e =>
        (e[0] === +sid && e[1] === tid) || (e[1] === +sid && e[0] === tid)
      );
      const to = getPos(nodes[tid]);
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
      if (isMST) {
        ctx.strokeStyle = '#ffcc0055';
        ctx.lineWidth   = 2.5;
        ctx.setLineDash([6, 4]);
      } else {
        ctx.strokeStyle = '#00ff8820';
        ctx.lineWidth   = 1;
        ctx.setLineDash([]);
      }
      ctx.stroke();
      ctx.setLineDash([]);
    });
  }
}

function drawNodes() {
  nodes.forEach(node => {
    const { x, y } = getPos(node);
    const color = nodeColor(node.status);

    
    const grad = ctx.createRadialGradient(x, y, 2, x, y, NODE_R * 2.2);
    grad.addColorStop(0, color + '28');
    grad.addColorStop(1, 'transparent');
    ctx.beginPath();
    ctx.arc(x, y, NODE_R * 2.2, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();

    
    if (attackingNodeId === node.id) {
      const r = NODE_R + 7 + Math.sin(pulseT * 0.15) * 5;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.strokeStyle = '#ff880099';
      ctx.lineWidth   = 2;
      ctx.stroke();
    }

    
    if (node.status === 'cascaded') {
      ctx.beginPath();
      ctx.arc(x, y, NODE_R + 5, 0, Math.PI * 2);
      ctx.strokeStyle = '#cc88ff66';
      ctx.lineWidth   = 1.5;
      ctx.setLineDash([4, 3]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    
    ctx.beginPath();
    ctx.arc(x, y, NODE_R, 0, Math.PI * 2);
    ctx.fillStyle   = color + '1a';
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth   = 1.5;
    ctx.stroke();

    
    ctx.beginPath();
    ctx.arc(x, y, 4, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();

    
    const fSize = Math.max(7, Math.round(canvas.width * 0.012));
    ctx.fillStyle = color;
    ctx.font      = `${fSize}px Share Tech Mono, monospace`;
    ctx.textAlign = 'center';
    node.label.split(' ').forEach((w, i) => {
      ctx.fillText(w, x, y + NODE_R + 11 + i * 11);
    });
  });
}

function render() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#00ff8806';
  ctx.lineWidth   = 0.5;
  for (let gx = 0; gx < canvas.width; gx += 40) {
    ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, canvas.height); ctx.stroke();
  }
  for (let gy = 0; gy < canvas.height; gy += 40) {
    ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(canvas.width, gy); ctx.stroke();
  }
  drawEdges();
  drawNodes();
  updateMetrics();
}


let animId = null;

function startAnimLoop() {
  if (animId) return;
  (function loop() {
    pulseT++;
    render();
    animId = requestAnimationFrame(loop);
  })();
}

function stopAnimLoop() {
  if (animId) { cancelAnimationFrame(animId); animId = null; }
  attackingNodeId = null;
  render();
}


canvas.addEventListener('click', function (e) {
  const rect   = canvas.getBoundingClientRect();
  const scaleX = canvas.width  / rect.width;
  const scaleY = canvas.height / rect.height;
  const mx = (e.clientX - rect.left) * scaleX;
  const my = (e.clientY - rect.top)  * scaleY;

  nodes.forEach(node => {
    const { x, y } = getPos(node);
    if (Math.hypot(mx - x, my - y) > NODE_R) return;

    if (node.status === 'safe' || node.status === 'cascaded') {
      defendNode(node.id);
    } else if (node.status === 'infected') {
      addLog(`✖ Cannot defend compromised node: ${node.label}`, 'warn');
    } else if (node.status === 'defended') {
      addLog(`${node.label} already protected`, '');
    }
  });
});


function buildDFSOrder(startId) {
  const visited = new Set();
  const order   = [];

  function dfs(id) {
    if (visited.has(id)) return;
    visited.add(id);

    
    order.push(id);
    if (isShielded(id)) return;   

    adjacencyList[id].forEach(n => { if (!visited.has(n)) dfs(n); });
  }

  dfs(startId);
  return order;
}

function startWaveAttack() {
  if (attackRunning) return;
  attackRunning = true;
  setButtonsDisabled(true);
  document.getElementById('waveDisplay').textContent = 'Scenario: DFS Attack Running…';
  addLog('⚡ DFS Attack from Entry Points A & B', 'error');

  // Rebuild order NOW (reflects current defences)
  const o14 = buildDFSOrder(14);
  const o15 = buildDFSOrder(15);

  // Interleave then dedupe
  const merged = [], seen = new Set();
  const max = Math.max(o14.length, o15.length);
  for (let i = 0; i < max; i++) {
    if (i < o14.length && !seen.has(o14[i])) { seen.add(o14[i]); merged.push(o14[i]); }
    if (i < o15.length && !seen.has(o15[i])) { seen.add(o15[i]); merged.push(o15[i]); }
  }

  startAnimLoop();
  animateAttack(merged, 0, 'DFS');
}


function buildBFSOrder(starts) {
  const queue   = [...starts];
  const visited = new Set(starts);
  const order   = [];

  while (queue.length) {
    const id = queue.shift();
    order.push(id);
    if (isShielded(id)) continue;  // ← WALL: don't expand neighbours

    adjacencyList[id].forEach(n => {
      if (!visited.has(n)) { visited.add(n); queue.push(n); }
    });
  }
  return order;
}

function startBFSAttack() {
  if (attackRunning) return;
  attackRunning = true;
  setButtonsDisabled(true);
  document.getElementById('waveDisplay').textContent = 'Scenario: BFS Spread Analysis…';
  addLog('⚡ BFS Threat Spread from Entry Points A & B', 'warn');

  const order = buildBFSOrder([14, 15]);
  startAnimLoop();
  animateAttack(order, 0, 'BFS');
}


function animateAttack(order, step, mode) {
  if (step >= order.length) {
    attackRunning   = false;
    attackingNodeId = null;
    setButtonsDisabled(false);
    stopAnimLoop();
    const infected = nodes.filter(n => n.status === 'infected').length;
    addLog(`${mode} complete — ${infected} nodes compromised`, infected > 4 ? 'error' : 'warn');
    document.getElementById('waveDisplay').textContent =
      `Scenario: ${mode} complete — ${infected} compromised`;
    return;
  }

  const id   = order[step];
  const node = nodes[id];
  attackingNodeId = id;

  if (isShielded(id)) {
    
    const tag = node.status === 'defended' ? '🛡 Blocked (defended)' : '💜 Blocked (cascade)';
    addLog(`  ${tag}: ${node.label} — path terminated`, node.status === 'cascaded' ? 'cascade' : 'info');
  } else if (node.status !== 'infected') {
    node.status = 'infected';
    addLog(`  ✖ Compromised: ${node.label}`, 'error');
  }

  const delay = node.weight >= 7 ? 700 : 380;
  attackTimeout = setTimeout(() => animateAttack(order, step + 1, mode), delay);
}


function primMST() {
  const inMST = new Set([0]);
  const edges  = [];
  while (inMST.size < nodes.length) {
    let best = null, bestW = Infinity;
    inMST.forEach(u => {
      adjacencyList[u].forEach(v => {
        if (!inMST.has(v)) {
          const w = edgeWeight(u, v);
          if (w < bestW) { bestW = w; best = [u, v]; }
        }
      });
    });
    if (!best) break;
    inMST.add(best[1]);
    edges.push(best);
  }
  return edges;
}

function toggleMSTHint() {
  mstHintActive = !mstHintActive;
  if (mstHintActive) {
    mstEdges = primMST();
    addLog(`MST map ON — ${mstEdges.length} critical edges highlighted`, 'info');
  } else {
    mstEdges = [];
    addLog('MST map OFF', '');
  }
  render();
}


function resetGame() {
  if (attackTimeout) { clearTimeout(attackTimeout); attackTimeout = null; }
  attackRunning   = false;
  attackingNodeId = null;
  stopAnimLoop();

  nodes = nodesDef.map(n => ({ ...n }));
  defenseStack.length = 0;
  mstHintActive = false;
  mstEdges      = [];

  setButtonsDisabled(false);
  document.getElementById('logs').innerHTML          = '<p>[System Reset]</p>';
  document.getElementById('waveDisplay').textContent = 'Scenario: Idle';
  document.getElementById('gameMessage').textContent = '';
  render();
}


function setButtonsDisabled(state) {
  document.querySelectorAll('#controls button').forEach(btn => {
    if (!btn.textContent.includes('Reset')) btn.disabled = state;
  });
}


window.addEventListener('resize', resizeCanvas);
window.addEventListener('load', () => {
  resizeCanvas();
  addLog('Network topology loaded — 16 nodes active', 'info');
  addLog('⚠ Entry Points A & B pre-compromised', 'warn');
  addLog('Click GREEN nodes to defend. Cascade shields neighbours automatically.', '');
});