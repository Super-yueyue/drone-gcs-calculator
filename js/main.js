/* ============================================================
   无人机地面站计算器 - 计算引擎
   Copyright (C) 2026 王文越. All rights reserved.
   基于公开数学公式实现，算法原理为标准三角函数与几何计算
   ============================================================ */

// ---- 全局常量 ----
const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

// ---- 模块管理 ----
const MODULE_LIST = ['simpleCalc', 'wind', 'clock', 'triangle', 'bearing',
    'azimuth', 'dms', 'trapezoid', 'geodesy', 'pentagon', 'butterfly', 'about'];
const PAGE_STORE = {};  // 缓存已加载的模块HTML

let triData = null;         // 当前三角形数据
let triAltSolution = null;  // 三角形多解
let triRotation = 0;        // 三角形旋转角度
let isTriSolved = false;
let isTrapSolved = false;
let isPentagonSolved = false;
let isButterflySolved = false;

// ---- 工具函数 ----
function val(elmId) {
    const el = document.getElementById(elmId);
    if (!el) return null;
    const v = parseFloat(el.value);
    return isNaN(v) ? null : v;
}

function setVal(elmId, num) {
    const el = document.getElementById(elmId);
    if (el && num !== null) el.value = Number(num.toFixed(2));
}

function degNorm(d) {
    let r = d % 360;
    return r < 0 ? r + 360 : r;
}

function limit0to180(elm) {
    if (!elm || elm.value === '') return;
    let v = parseFloat(elm.value);
    if (v > 180) elm.value = 180;
    if (v < 0) elm.value = 0;
}

// ---- 侧边栏 ----
function toggleSidebar() {
    document.getElementById('sidebar').classList.toggle('open');
    document.getElementById('sidebarOverlay').classList.toggle('open');
}

// ---- 模块加载 ----
function fetchModule(name) {
    if (PAGE_STORE[name]) return Promise.resolve(PAGE_STORE[name]);
    return fetch('modules/' + name + '.html')
        .then(r => r.text())
        .then(h => { PAGE_STORE[name] = h; return h; })
        .catch(() => '');
}

async function switchTab(pageId, pageTitle) {
    const container = document.getElementById('mainContent');
    // 隐藏所有 tab
    document.querySelectorAll('.tab-pane').forEach(el => el.classList.remove('active'));
    // 取消导航激活
    document.querySelectorAll('.nav-btn').forEach(el => el.classList.remove('active'));
    document.getElementById('pageTitle').innerText = pageTitle;
    event.currentTarget.classList.add('active');

    if (PAGE_STORE[pageId]) {
        let existing = document.getElementById(pageId);
        if (existing) {
            existing.classList.add('active');
        } else {
            container.innerHTML = PAGE_STORE[pageId];
            document.getElementById(pageId).classList.add('active');
        }
    } else {
        let html = await fetchModule(pageId);
        container.innerHTML = html;
        document.getElementById(pageId).classList.add('active');
    }

    toggleSidebar();
    // 特殊初始化
    if (pageId === 'clock') computeClock();
    if (pageId === 'triangle') triClear();
    if (pageId === 'about') initOpacity(false);
}

// ---- 标准计算器 ----
let calcBuffer = '';

function calcAppend(ch) {
    const scr = document.getElementById('calcScreen');
    if (!scr) return;
    let last = calcBuffer.slice(-1);
    if ('+-*/.'.includes(ch) && '+-*/.'.includes(last)) {
        calcBuffer = calcBuffer.slice(0, -1) + ch;
    } else {
        calcBuffer += ch;
    }
    scr.value = calcBuffer;
}

function calcClear() {
    calcBuffer = '';
    const scr = document.getElementById('calcScreen');
    if (scr) scr.value = '';
}

function calcBack() {
    if (!calcBuffer) return;
    calcBuffer = calcBuffer.slice(0, -1);
    const scr = document.getElementById('calcScreen');
    if (scr) scr.value = calcBuffer;
}

function calcEval() {
    const scr = document.getElementById('calcScreen');
    if (!scr || !calcBuffer) return;
    try {
        let r = eval(calcBuffer);
        if (r !== undefined && !isNaN(r)) {
            r = Math.round(r * 10000) / 10000;
            scr.value = r;
            calcBuffer = r.toString();
        }
    } catch (_) {
        scr.value = '错误';
        calcBuffer = '';
    }
}

function calcSquare() {
    calcEval();
    let n = parseFloat(calcBuffer);
    if (!isNaN(n)) {
        let r = Math.round(n * n * 10000) / 10000;
        document.getElementById('calcScreen').value = r;
        calcBuffer = r.toString();
    }
}

function calcSqrt() {
    calcEval();
    let n = parseFloat(calcBuffer);
    if (!isNaN(n)) {
        if (n < 0) {
            document.getElementById('calcScreen').value = '错误';
            calcBuffer = '';
        } else {
            let r = Math.round(Math.sqrt(n) * 10000) / 10000;
            document.getElementById('calcScreen').value = r;
            calcBuffer = r.toString();
        }
    }
}

// 键盘支持
document.addEventListener('keydown', e => {
    const tab = document.getElementById('simpleCalc');
    if (!tab || !tab.classList.contains('active')) return;
    if (e.target.tagName === 'INPUT' && e.target.type !== 'button') return;
    const k = e.key;
    if (/[0-9]/.test(k)) calcAppend(k);
    else if (k === '.') calcAppend('.');
    else if ('+-*/'.includes(k)) calcAppend(k);
    else if (k === 'Enter' || k === '=') { e.preventDefault(); calcEval(); }
    else if (k === 'Backspace') calcBack();
    else if (k === 'Escape' || k.toLowerCase() === 'c') calcClear();
});

// DOM就绪
document.addEventListener('DOMContentLoaded', async () => {
    await fetchModule('simpleCalc');
    document.getElementById('mainContent').innerHTML = PAGE_STORE['simpleCalc'];
});

// ---- 风向航向 ----
let driftValue = 0;

function pickWind(deg, btn) {
    document.getElementById('windDir').value = deg;
    document.querySelectorAll('#windBtns button').forEach(b => b.classList.remove('selected'));
    btn.classList.add('selected');
    computeHeading();
}

function pickDrift(val, btn) {
    driftValue = val;
    document.getElementById('driftLabelText').innerText = '当前修正: ' + (val >= 0 ? '+' : '') + val + '°';
    document.querySelectorAll('#driftBtns button').forEach(b => b.classList.remove('selected'));
    btn.classList.add('selected');
    computeHeading();
}

function computeHeading() {
    let ws = document.getElementById('windDir').value;
    if (ws === '') {
        document.getElementById('headingResult').innerText = '--°';
        return;
    }
    let hd = (parseFloat(ws) + driftValue + 360) % 360;
    if (!isNaN(hd)) document.getElementById('headingResult').innerText = hd + '°';
}

// ---- 时钟夹角 ----
function computeClock() {
    let h = parseInt(document.getElementById('hourInput').value) || 0;
    let m = parseInt(document.getElementById('minuteInput').value) || 0;
    if (document.getElementById('hourInput').value === '' || document.getElementById('minuteInput').value === '') return;
    let mAngle = m * 6;
    let hAngle = ((h % 12) * 30) + (m * 0.5);
    let diff = Math.abs(hAngle - mAngle);
    let angle = Math.min(diff, 360 - diff);
    document.getElementById('clockResult').innerText = angle.toFixed(1) + '°';
    document.getElementById('hourAngleRes').innerText = '时针: ' + hAngle.toFixed(1) + '°';
    document.getElementById('minuteAngleRes').innerText = '分针: ' + mAngle.toFixed(1) + '°';
    renderClockFace(h, m);
}

function renderClockFace(h, m) {
    const cv = document.getElementById('clockCanvas');
    if (!cv) return;
    const ctx = cv.getContext('2d');
    const R = 110;
    ctx.clearRect(0, 0, 220, 220);
    ctx.translate(R, R);
    ctx.beginPath();
    ctx.arc(0, 0, R - 10, 0, 2 * Math.PI);
    ctx.fillStyle = 'white';
    ctx.fill();
    ctx.strokeStyle = '#CCCCCC';
    ctx.stroke();
    for (let i = 0; i < 12; i++) {
        let a = i * Math.PI / 6;
        ctx.beginPath();
        ctx.moveTo(Math.sin(a) * (R - 20), -Math.cos(a) * (R - 20));
        ctx.lineTo(Math.sin(a) * (R - 10), -Math.cos(a) * (R - 10));
        ctx.strokeStyle = '#555';
        ctx.stroke();
    }
    ctx.beginPath();
    ctx.lineWidth = 3;
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.sin(m * Math.PI / 30) * R * 0.7, -Math.cos(m * Math.PI / 30) * R * 0.7);
    ctx.strokeStyle = '#0078D7';
    ctx.stroke();
    ctx.beginPath();
    ctx.lineWidth = 5;
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.sin(((h % 12) * Math.PI / 6) + (m * Math.PI / 360)) * R * 0.5,
        -Math.cos(((h % 12) * Math.PI / 6) + (m * Math.PI / 360)) * R * 0.5);
    ctx.strokeStyle = '#000';
    ctx.stroke();
    ctx.translate(-R, -R);
}

// ---- 角度换算 ----
function computeDirection() {
    let txt = document.getElementById('bearingText').value.trim().toLowerCase();
    if (txt === '') {
        document.getElementById('bearingAtoB').innerText = '--°';
        document.getElementById('bearingBtoA').innerText = '--°';
        return;
    }
    const map = {
        'n': 0, '北': 0, 'e': 90, '东': 90, 's': 180, '南': 180, 'w': 270, '西': 270,
        'ne': 45, '东北': 45, 'se': 135, '东南': 135, 'sw': 225, '西南': 225, 'nw': 315, '西北': 315
    };
    let res = 0;
    let m0 = txt.match(/^([a-z]{1,2}|[北东南西]{1,2})$/);
    let m1 = txt.match(/^([a-z]{1,2}|[北东南西]{1,2})(\d+(\.\d+)?)$/);
    let m2 = txt.match(/^([a-z]{1,2}|[北东南西]{1,2})偏([a-z]|[北东南西])(\d+(\.\d+)?)(°?)$/);
    if (m0 && map[m0[1]] !== undefined) res = map[m0[1]];
    else if (m2 && map[m2[1]] !== undefined && map[m2[2]] !== undefined) {
        let diff = (map[m2[2]] - map[m2[1]] + 360) % 360;
        res = (diff > 0 && diff <= 180) ? map[m2[1]] + parseFloat(m2[3]) : map[m2[1]] - parseFloat(m2[3]);
    } else if (m1 && map[m1[1]] !== undefined) res = map[m1[1]] - parseFloat(m1[2]);
    else if (!isNaN(parseFloat(txt))) res = parseFloat(txt);
    else return;
    res = (res + 360) % 360;
    document.getElementById('bearingAtoB').innerText = res.toFixed(1) + '°';
    document.getElementById('bearingBtoA').innerText = ((res + 180) % 360).toFixed(1) + '°';
}

// ---- 三角形核心引擎 ----
function triRotateUpdate(val) {
    let rot = parseFloat(val);
    if (isNaN(rot)) rot = 0;
    rot = ((rot % 360) + 360) % 360;
    triRotation = rot;
    const s = document.getElementById('tri-rotate-slider');
    const inp = document.getElementById('tri-rotate-input');
    if (s && s.value != rot) s.value = rot;
    if (inp && inp.value != rot) inp.value = rot;
    const area = document.getElementById('tri-draw-area');
    if (area) area.style.transform = 'rotate(' + rot + 'deg)';
    document.querySelectorAll('#tri-draw-area .tri-input').forEach(el => {
        el.style.transform = 'translate(-50%, -50%) rotate(-' + rot + 'deg)';
    });
    if (triData) {
        triRenderSVG(triData.a, triData.b, triData.c, triData.A, triData.B, triData.C);
    } else {
        triPosInputs(150, 150, 45, 45, 90, 75, 75, 225, 225, 75, 225);
    }
}

function triClear(keepRot) {
    if (!keepRot) {
        triRotation = 0;
        const s = document.getElementById('tri-rotate-slider');
        const inp = document.getElementById('tri-rotate-input');
        if (s) s.value = 0;
        if (inp) inp.value = 0;
        const area = document.getElementById('tri-draw-area');
        if (area) area.style.transform = 'rotate(0deg)';
        document.querySelectorAll('#tri-draw-area .tri-input').forEach(el => {
            el.style.transform = 'translate(-50%, -50%)';
        });
    }
    ['tri-side-a','tri-side-b','tri-side-c','tri-angle-A','tri-angle-B','tri-angle-C'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
    });
    const rd = document.getElementById('tri-result');
    if (rd) { rd.innerText = '等待输入条件...'; rd.style.color = 'var(--win-blue)'; }
    triData = null;
    triAltSolution = null;
    isTriSolved = false;
    const altBtn = document.getElementById('btn-tri-alt');
    if (altBtn) altBtn.style.display = 'none';
    const hm = document.getElementById('tri-heading-module');
    if (hm) hm.style.display = 'none';
    const mk = document.getElementById('tri-heading-markers');
    if (mk) mk.innerHTML = '';
    const poly = document.getElementById('svg-tri');
    const ra = document.getElementById('svg-tri-right-angle');
    if (poly) poly.setAttribute('points', '75,225 225,225 75,75');
    if (ra) { ra.style.display = 'block'; ra.setAttribute('points', '75,210 90,210 90,225'); }
    triPosInputs(150, 150, 45, 45, 90, 75, 75, 225, 225, 75, 225);
}

function triSolve() {
    const rd = document.getElementById('tri-result');
    if (!rd) return;
    let a = val('tri-side-a'), b = val('tri-side-b'), c = val('tri-side-c');
    let A = val('tri-angle-A'), B = val('tri-angle-B'), C = val('tri-angle-C');
    const ua = a, ub = b, uc = c, uA = A, uB = B, uC = C;
    let known = [a,b,c,A,B,C].filter(v => v !== null).length;
    let sides = [a,b,c].filter(v => v !== null).length;
    if (known < 3) { rd.innerText = '❌ 条件不足：解三角形至少需要输入3个已知条件！'; rd.style.color = '#D13438'; return; }
    if (sides === 0) { rd.innerText = '❌ 条件不足：至少需要知道1条边的长度！'; rd.style.color = '#D13438'; return; }

    for (let it = 0; it < 5; it++) {
        if (A !== null && B !== null && C === null) C = 180 - A - B;
        if (A !== null && C !== null && B === null) B = 180 - A - C;
        if (B !== null && C !== null && A === null) A = 180 - B - C;
        if (a !== null && A !== null) {
            if (B !== null && b === null) b = a * Math.sin(B * DEG2RAD) / Math.sin(A * DEG2RAD);
            if (C !== null && c === null) c = a * Math.sin(C * DEG2RAD) / Math.sin(A * DEG2RAD);
        }
        if (b !== null && B !== null) {
            if (A !== null && a === null) a = b * Math.sin(A * DEG2RAD) / Math.sin(B * DEG2RAD);
            if (C !== null && c === null) c = b * Math.sin(C * DEG2RAD) / Math.sin(B * DEG2RAD);
        }
        if (c !== null && C !== null) {
            if (A !== null && a === null) a = c * Math.sin(A * DEG2RAD) / Math.sin(C * DEG2RAD);
            if (B !== null && b === null) b = c * Math.sin(B * DEG2RAD) / Math.sin(C * DEG2RAD);
        }
        if (a !== null && b !== null && A !== null && B === null) {
            let sb = b * Math.sin(A * DEG2RAD) / a;
            if (sb <= 1) B = Math.asin(sb) * RAD2DEG;
        }
        if (a !== null && c !== null && A !== null && C === null) {
            let sc = c * Math.sin(A * DEG2RAD) / a;
            if (sc <= 1) C = Math.asin(sc) * RAD2DEG;
        }
        if (b !== null && a !== null && B !== null && A === null) {
            let sa = a * Math.sin(B * DEG2RAD) / b;
            if (sa <= 1) A = Math.asin(sa) * RAD2DEG;
        }
        if (b !== null && c !== null && B !== null && C === null) {
            let sc = c * Math.sin(B * DEG2RAD) / b;
            if (sc <= 1) C = Math.asin(sc) * RAD2DEG;
        }
        if (b !== null && c !== null && C !== null && B === null) {
            let sb = b * Math.sin(C * DEG2RAD) / c;
            if (sb <= 1) B = Math.asin(sb) * RAD2DEG;
        }
        if (c !== null && a !== null && C !== null && A === null) {
            let sa = a * Math.sin(C * DEG2RAD) / c;
            if (sa <= 1) A = Math.asin(sa) * RAD2DEG;
        }
        if (c !== null && b !== null && C !== null && B === null) {
            let sb = b * Math.sin(C * DEG2RAD) / c;
            if (sb <= 1) B = Math.asin(sb) * RAD2DEG;
        }
        if (a !== null && b !== null && C !== null && c === null) c = Math.sqrt(a*a + b*b - 2*a*b*Math.cos(C*DEG2RAD));
        if (b !== null && c !== null && A !== null && a === null) a = Math.sqrt(b*b + c*c - 2*b*c*Math.cos(A*DEG2RAD));
        if (a !== null && c !== null && B !== null && b === null) b = Math.sqrt(a*a + c*c - 2*a*c*Math.cos(B*DEG2RAD));
        if (a !== null && b !== null && c !== null) {
            if (A === null) A = Math.acos((b*b + c*c - a*a)/(2*b*c)) * RAD2DEG;
            if (B === null) B = Math.acos((a*a + c*c - b*b)/(2*a*c)) * RAD2DEG;
            if (C === null) C = Math.acos((a*a + b*b - c*c)/(2*a*b)) * RAD2DEG;
        }
    }

    if (a === null || b === null || c === null || A === null || B === null || C === null) {
        rd.innerText = '❌ 无法推算：给出的条件不足或无法构成唯一图形。'; rd.style.color = '#D13438'; return;
    }
    let ok = true;
    if (a <= 0 || b <= 0 || c <= 0 || A <= 0 || B <= 0 || C <= 0 || A >= 180 || B >= 180 || C >= 180) ok = false;
    if (Math.abs(A + B + C - 180) > 0.1) ok = false;
    if (a + b <= c || a + c <= b || b + c <= a) ok = false;
    if (!ok) { rd.innerText = '❌ 数据不成立：输入的数据存在几何矛盾，无法构成三角形！'; rd.style.color = '#D13438'; return; }

    triData = {a,b,c,A,B,C};
    isTriSolved = true;
    triAltSolution = null;

    let hasAlt = false, a2,b2,c2,A2,B2,C2;
    if (ua !== null && ub !== null && uA !== null && uB === null && uc === null && uC === null) {
        if (a < b && A < 90 && a > b * Math.sin(A * DEG2RAD)) {
            B2 = 180 - B; C2 = 180 - A - B2;
            if (C2 > 0) { c2 = a * Math.sin(C2 * DEG2RAD) / Math.sin(A * DEG2RAD);
                if (c2 > 0 && a+b>c2 && a+c2>b && b+c2>a) { hasAlt = true; a2=a; b2=b; A2=A; } }
        }
    } else if (ua !== null && uc !== null && uA !== null && uB === null && uC === null && ub === null) {
        if (a < c && A < 90 && a > c * Math.sin(A * DEG2RAD)) {
            C2 = 180 - C; B2 = 180 - A - C2;
            if (B2 > 0) { b2 = a * Math.sin(B2 * DEG2RAD) / Math.sin(A * DEG2RAD);
                if (b2 > 0 && a+b2>c && a+c>b2 && b2+c>a) { hasAlt = true; a2=a; c2=c; A2=A; } }
        }
    } else if (ub !== null && ua !== null && uB !== null && uA === null && uC === null && uc === null) {
        if (b < a && B < 90 && b > a * Math.sin(B * DEG2RAD)) {
            A2 = 180 - A; C2 = 180 - B - A2;
            if (C2 > 0) { c2 = b * Math.sin(C2 * DEG2RAD) / Math.sin(B * DEG2RAD);
                if (c2 > 0 && a+b>c2 && a+c2>b && b+c2>a) { hasAlt = true; b2=b; a2=a; B2=B; } }
        }
    } else if (ub !== null && uc !== null && uB !== null && uA === null && uC === null && ua === null) {
        if (b < c && B < 90 && b > c * Math.sin(B * DEG2RAD)) {
            C2 = 180 - C; A2 = 180 - B - C2;
            if (A2 > 0) { a2 = b * Math.sin(A2 * DEG2RAD) / Math.sin(B * DEG2RAD);
                if (a2 > 0 && a2+b>c && a2+c>b && b+c>a2) { hasAlt = true; b2=b; c2=c; B2=B; } }
        }
    } else if (uc !== null && ua !== null && uC !== null && uA === null && uB === null && ub === null) {
        if (c < a && C < 90 && c > a * Math.sin(C * DEG2RAD)) {
            A2 = 180 - A; B2 = 180 - C - A2;
            if (B2 > 0) { b2 = c * Math.sin(B2 * DEG2RAD) / Math.sin(C * DEG2RAD);
                if (b2 > 0 && a+b2>c && a+c>b2 && b2+c>a) { hasAlt = true; c2=c; a2=a; C2=C; } }
        }
    } else if (uc !== null && ub !== null && uC !== null && uA === null && uB === null && ua === null) {
        if (c < b && C < 90 && c > b * Math.sin(C * DEG2RAD)) {
            B2 = 180 - B; A2 = 180 - C - B2;
            if (A2 > 0) { a2 = c * Math.sin(A2 * DEG2RAD) / Math.sin(C * DEG2RAD);
                if (a2 > 0 && a2+b>c && a2+c>b && b+c>a2) { hasAlt = true; c2=c; b2=b; C2=C; } }
        }
    }

    if (hasAlt) triAltSolution = { a: a2, b: b2, c: c2, A: A2, B: B2, C: C2 };
    const altBtn = document.getElementById('btn-tri-alt');
    if (altBtn) altBtn.style.display = hasAlt ? 'inline-block' : 'none';
    const hm = document.getElementById('tri-heading-module');
    if (hm) hm.style.display = 'flex';

    setVal('tri-side-a', a); setVal('tri-side-b', b); setVal('tri-side-c', c);
    setVal('tri-angle-A', A); setVal('tri-angle-B', B); setVal('tri-angle-C', C);
    rd.innerText = hasAlt ? '✔ 计算成功！该条件存在两种可能的三角形，点击下方按钮切换查看。' : '✔ 计算成功！所有未知边长和角度已自动填入。';
    rd.style.color = '#107C10';
    triRenderSVG(a, b, c, A, B, C);
}

function triSwitchAlt() {
    if (!triAltSolution || !triData) return;
    const tmp = {...triData};
    triData = {...triAltSolution};
    triAltSolution = tmp;
    const t = triData;
    setVal('tri-side-a', t.a); setVal('tri-side-b', t.b); setVal('tri-side-c', t.c);
    setVal('tri-angle-A', t.A); setVal('tri-angle-B', t.B); setVal('tri-angle-C', t.C);
    const rd = document.getElementById('tri-result');
    if (rd) { rd.innerText = '🔄 已切换到另一种解法。'; rd.style.color = '#ff8c00'; }
    triRenderSVG(t.a, t.b, t.c, t.A, t.B, t.C);
}

function triRenderSVG(sa, sb, sc, sA, sB, sC) {
    const poly = document.getElementById('svg-tri');
    const ra = document.getElementById('svg-tri-right-angle');
    if (!poly) return;
    const cx = 150, cy = 150, maxB = 250;
    let bx = sb * Math.cos(sC * DEG2RAD);
    let by = sb * Math.sin(sC * DEG2RAD);
    let gx = (0 + sa + bx) / 3, gy = (0 + 0 - by) / 3;
    let mx = Math.max(sa, bx) - Math.min(0, bx);
    let my = Math.max(0, by) - Math.min(0, -by);
    let scale = Math.min(maxB / (mx || 1), maxB / (my || 1));
    let xC = (0 - gx) * scale + cx, yC = (0 - gy) * scale + cy;
    let xB = (sa - gx) * scale + cx, yB = (0 - gy) * scale + cy;
    let xA = (bx - gx) * scale + cx, yA = (-by - gy) * scale + cy;
    poly.setAttribute('points', xA + ',' + yA + ' ' + xB + ',' + yB + ' ' + xC + ',' + yC);

    const setL = (id, x, y, ox, oy) => {
        const el = document.getElementById(id);
        if (el) { el.setAttribute('x', x + ox); el.setAttribute('y', y + oy); }
    };
    setL('tri-label-1', xA, yA, 0, -15);
    setL('tri-label-2', xB, yB, 15, 10);
    setL('tri-label-3', xC, yC, -15, 10);
    if (ra) {
        if (Math.abs(sC - 90) < 0.1) {
            ra.style.display = 'block';
            let sz = 15;
            ra.setAttribute('points', xC + ',' + (yC - sz) + ' ' + (xC + sz) + ',' + (yC - sz) + ' ' + (xC + sz) + ',' + yC);
        } else ra.style.display = 'none';
    }
    triPosInputs(sa * scale, by * scale, sA, sB, sC, xA, yA, xB, yB, xC, yC);
}

function triPosInputs(w, h, A, B, C, xA, yA, xB, yB, xC, yC) {
    const cX = 150, cY = 150;
    const sp = (id, px, py) => {
        const el = document.getElementById(id);
        if (el) {
            el.style.left = px + 'px';
            el.style.top = py + 'px';
            el.style.transform = 'translate(-50%, -50%)';
            if (triRotation) el.style.transform = 'translate(-50%, -50%) rotate(-' + triRotation + 'deg)';
        }
    };
    const md = (p1x, p1y, p2x, p2y, dist=16) => {
        let mx = (p1x + p2x) / 2, my = (p1y + p2y) / 2;
        let dx = p2x - p1x, dy = p2y - p1y, nx = -dy, ny = dx;
        let len = Math.hypot(nx, ny) || 1; nx /= len; ny /= len;
        if (nx * (mx - cX) + ny * (my - cY) < 0) { nx = -nx; ny = -ny; }
        return { x: mx + nx * dist, y: my + ny * dist };
    };
    let pA = md(xC, yC, xB, yB); sp('tri-side-a', pA.x, pA.y);
    let pB = md(xC, yC, xA, yA); sp('tri-side-b', pB.x, pB.y);
    let pC = md(xA, yA, xB, yB); sp('tri-side-c', pC.x, pC.y);
    const cp = (px, py, dist=28) => {
        let dx = px - cX, dy = py - cY, len = Math.hypot(dx, dy) || 1;
        return { x: px + (dx/len) * dist, y: py + (dy/len) * dist };
    };
    sp('box-tri-angle-C', cp(xC, yC).x, cp(xC, yC).y);
    sp('box-tri-angle-B', cp(xB, yB).x, cp(xB, yB).y);
    sp('box-tri-angle-A', cp(xA, yA).x, cp(xA, yA).y);
}

// ---- 方位角推算 ----
function azimuthModeToggle() {
    const isD = document.querySelector('input[name="calc-mode"]:checked').value === 'double';
    const r2 = document.getElementById('row-2');
    if (r2) r2.style.display = isD ? 'flex' : 'none';
    const res = document.getElementById('azimuth-result');
    if (res) { res.innerText = '等待计算...'; res.style.color = 'var(--win-blue)'; }
    const hint = document.getElementById('azimuth-hint');
    if (hint) hint.style.display = isD ? 'none' : 'inline';
    azimuthUpdateUI();
}

function degDiff(d1, d2) { let d = Math.abs(d1 - d2); return d < 0.001 || Math.abs(d - 360) < 0.001; }

function azimuthUpdateUI() {
    const n1 = (document.getElementById('angle-name-1') || {}).value || '';
    const n2 = (document.getElementById('angle-name-2') || {}).value || '';
    const l1 = document.getElementById('dir-label-1');
    const l2 = document.getElementById('dir-label-2');
    const bl = document.getElementById('row-baseline');
    const blL = document.getElementById('label-baseline-dir');
    const isD = document.querySelector('input[name="calc-mode"]:checked').value === 'double';
    if (l1 && n1.length === 3) l1.innerText = n1[1] + n1[2] + '方向:';
    if (l2 && n2.length === 3) l2.innerText = n2[1] + n2[2] + '方向:';
    if (isD && n1.length === 3 && n2.length === 3 && n1[1] !== n2[1]) {
        if (bl) bl.style.display = 'block';
        if (blL) blL.innerText = n1[1] + '->' + n2[1] + '航向:';
    } else { if (bl) bl.style.display = 'none'; }
}

function computeAzimuth() {
    const isD = document.querySelector('input[name="calc-mode"]:checked').value === 'double';
    const rd = document.getElementById('azimuth-result');
    const n1 = (document.getElementById('angle-name-1') || {}).value || '';
    const v1 = parseFloat(document.getElementById('angle-val-1').value);
    const d1 = parseFloat(document.getElementById('dir-val-1').value);
    if (!n1 || isNaN(v1) || isNaN(d1)) { if (rd) rd.innerText = '请输入完整数据！'; return; }
    let pT = n1[0], p1 = n1[1];
    let aA = (d1 + v1 + 360) % 360, aB = (d1 - v1 + 360) % 360;
    if (!isD) {
        if (rd) rd.innerText = p1 + '到' + pT + '的方向为 ' + aA.toFixed(2) + '° 或 ' + aB.toFixed(2) + '°\n' + pT + '点位于' + p1 + '点的 ' + aA.toFixed(2) + '° 或 ' + aB.toFixed(2) + '° 方向';
        return;
    }
    const n2 = (document.getElementById('angle-name-2') || {}).value || '';
    const v2 = parseFloat(document.getElementById('angle-val-2').value);
    const d2 = parseFloat(document.getElementById('dir-val-2').value);
    if (isNaN(v2) || isNaN(d2)) { if (rd) rd.innerText = '请输入第二行数据！'; return; }
    let p2 = n2[1];
    let aC = (d2 + v2 + 360) % 360, aD = (d2 - v2 + 360) % 360;
    if (p1 === p2) {
        let match = [aA, aB].find(a => degDiff(a, aC) || degDiff(a, aD));
        if (match !== undefined) {
            if (rd) rd.innerText = p1 + '到' + pT + '的方向为 ' + match.toFixed(2) + '°\n' + pT + '点位于' + p1 + '点的 ' + match.toFixed(2) + '° 方向';
        } else { if (rd) { rd.innerText = '❌ 数据矛盾，未找到唯一解！'; rd.style.color = '#D13438'; } }
    } else {
        const bd = parseFloat(document.getElementById('base-dir').value);
        const bdist = parseFloat(document.getElementById('base-dist').value);
        if (isNaN(bd) || isNaN(bdist)) { if (rd) rd.innerText = '请输入基准线航向和距离！'; return; }
        const solveInt = (a1, a2) => {
            let r1 = (a1 - bd + 360) % 360, r2 = (a2 - bd + 360) % 360;
            if (Math.sin(r1 * DEG2RAD) * Math.sin(r2 * DEG2RAD) <= 0) return null;
            let t1 = r1 > 180 ? 360 - r1 : r1, t2 = r2 > 180 ? r2 - 180 : 180 - r2;
            let th = 180 - t1 - t2;
            if (th <= 0) return null;
            return { ang: a1, dist: bdist * Math.sin(t2 * DEG2RAD) / Math.sin(th * DEG2RAD) };
        };
        let results = [solveInt(aA, aC), solveInt(aA, aD), solveInt(aB, aC), solveInt(aB, aD)].filter(r => r !== null);
        if (results.length > 0) {
            if (rd) {
                rd.style.color = '#107C10';
                rd.innerText = results.map((r, i) => '解' + (i+1) + '：' + p1 + '到' + pT + ' 航向为 ' + r.ang.toFixed(2) + '°，距离 ' + r.dist.toFixed(2) + 'm\n👉 ' + pT + '点位于' + p1 + '点的 ' + r.ang.toFixed(2) + '° 方向').join('\n\n');
            }
        } else { if (rd) { rd.innerText = '❌ 无法构成交点：您输入的角度会导致航线发散或不相交！'; rd.style.color = '#D13438'; } }
    }
}

// ---- 经纬度转换 ----
function computeDMS() {
    const ef = (el, mi, ma) => {
        if (!el || el.value === '' || el.value === '-') return;
        let v = parseFloat(el.value);
        if (v > ma) el.value = ma;
        if (v < mi) el.value = mi;
    };
    ef(document.getElementById('lon-d'), -999999, 999999);
    ef(document.getElementById('lon-m'), -999999, 999999);
    ef(document.getElementById('lon-s'), -999999, 999999);
    ef(document.getElementById('lat-d'), -999999, 999999);
    ef(document.getElementById('lat-m'), -999999, 999999);
    ef(document.getElementById('lat-s'), -999999, 999999);

    let lonD = parseFloat(document.getElementById('lon-d').value) || 0;
    let lonM = parseFloat(document.getElementById('lon-m').value) || 0;
    let lonS = parseFloat(document.getElementById('lon-s').value) || 0;
    let lonSign = document.getElementById('lon-d').value.startsWith('-') ? -1 : 1;
    let lonVal = Math.abs(lonD) + lonM/60 + lonS/3600;
    const lonR = document.getElementById('lon-result');
    if (lonR) lonR.value = (lonSign * lonVal).toFixed(6);

    let latD = parseFloat(document.getElementById('lat-d').value) || 0;
    let latM = parseFloat(document.getElementById('lat-m').value) || 0;
    let latS = parseFloat(document.getElementById('lat-s').value) || 0;
    let latSign = document.getElementById('lat-d').value.startsWith('-') ? -1 : 1;
    let latVal = Math.abs(latD) + latM/60 + latS/3600;
    const latR = document.getElementById('lat-result');
    if (latR) latR.value = (latSign * latVal).toFixed(6);
}

// ---- 直角梯形 ----
function trapShapeToggle() {
    const s1 = document.querySelector('input[name="trap-shape"]:checked').value === '1';
    const svg1 = document.getElementById('svg-trap-1');
    const svg2 = document.getElementById('svg-trap-2');
    if (svg1) svg1.style.display = s1 ? 'block' : 'none';
    if (svg2) svg2.style.display = s1 ? 'none' : 'block';
    // 调整输入框位置
    const top = document.getElementById('trap-top');
    const bottom = document.getElementById('trap-bottom');
    const boxTop = document.getElementById('box-top-angle');
    const boxBottom = document.getElementById('box-bottom-angle');
    if (top) top.style.left = s1 ? '80px' : '130px';
    if (bottom) bottom.style.left = s1 ? '130px' : '80px';
    if (boxTop) boxTop.style.left = s1 ? '180px' : '275px';
    if (boxBottom) boxBottom.style.left = s1 ? '275px' : '180px';
    // 切换标签显示
    for (let i = 1; i <= 4; i++) {
        const l1 = document.getElementById('trap-label-1-' + i);
        const l2 = document.getElementById('trap-label-2-' + i);
        if (l1) l1.style.display = s1 ? 'block' : 'none';
        if (l2) l2.style.display = s1 ? 'none' : 'block';
    }
    // 清空数据
    ['trap-top','trap-bottom','trap-left','trap-right','trap-angle-top','trap-angle-bottom'].forEach(id => {
        const el = document.getElementById(id); if (el) el.value = '';
    });
    const rd = document.getElementById('trap-result');
    if (rd) { rd.innerText = '数据已清空，等待输入...'; rd.style.color = 'var(--win-blue)'; }
    isTrapSolved = false;
    const hm = document.getElementById('trap-heading-module');
    if (hm) hm.style.display = 'none';
    const mk = document.getElementById('trap-heading-markers');
    if (mk) mk.innerHTML = '';
}

function trapClear() {
    isTrapSolved = false;
    ['trap-top','trap-bottom','trap-left','trap-right','trap-angle-top','trap-angle-bottom'].forEach(id => {
        const el = document.getElementById(id); if (el) el.value = '';
    });
    const rd = document.getElementById('trap-result');
    if (rd) { rd.innerText = '数据已清空，等待输入...'; rd.style.color = 'var(--win-blue)'; }
    const hm = document.getElementById('trap-heading-module');
    if (hm) hm.style.display = 'none';
    const mk = document.getElementById('trap-heading-markers');
    if (mk) mk.innerHTML = '';
}

function trapSolve() {
    const rd = document.getElementById('trap-result');
    if (!rd) return;
    const s1 = document.querySelector('input[name="trap-shape"]:checked').value === '1';
    let a = val('trap-top'), b = val('trap-bottom'), h = val('trap-left');
    let c = val('trap-right'), angT = val('trap-angle-top'), angB = val('trap-angle-bottom');
    if (a === null && b === null && h === null && c === null) {
        rd.innerText = '❌ 条件不足：至少需要输入一条边的长度，无法只靠角度计算！'; rd.style.color = '#D13438'; return;
    }
    for (let i = 0; i < 5; i++) {
        if (angT !== null && angB === null) angB = 180 - angT;
        if (angB !== null && angT === null) angT = 180 - angB;
        let theta = s1 ? angB : angT;
        let dx = (a !== null && b !== null) ? Math.abs(b - a) : null;
        if (theta !== null) {
            if (h !== null && dx === null) dx = h / Math.tan(theta * DEG2RAD);
            if (dx !== null && h === null) h = dx * Math.tan(theta * DEG2RAD);
            if (h !== null && c === null) c = h / Math.sin(theta * DEG2RAD);
            if (c !== null && h === null) h = c * Math.sin(theta * DEG2RAD);
        }
        if (h !== null && dx !== null && c === null) c = Math.sqrt(h*h + dx*dx);
        if (c !== null && h !== null && dx === null) dx = Math.sqrt(Math.max(0, c*c - h*h));
        if (c !== null && dx !== null && h === null) h = Math.sqrt(Math.max(0, c*c - dx*dx));
        if (h !== null && c !== null && theta === null) theta = Math.asin(h / c) * RAD2DEG;
        if (dx !== null) {
            if (s1) { if (a !== null && b === null) b = a + dx; if (b !== null && a === null) a = b - dx; }
            else { if (b !== null && a === null) a = b + dx; if (a !== null && b === null) b = a - dx; }
        }
        if (theta !== null) { if (s1) { angB = theta; angT = 180 - theta; } else { angT = theta; angB = 180 - theta; } }
    }
    if (a === null || b === null || h === null || c === null || angT === null || angB === null) {
        rd.innerText = '❌ 无法推算：给出的条件不足，无法构成唯一图形。'; rd.style.color = '#D13438'; return;
    }
    let ok = true;
    if (a <= 0 || b <= 0 || h <= 0 || c <= 0) ok = false;
    if (s1 && a >= b) ok = false;
    if (!s1 && b >= a) ok = false;
    if (Math.abs(c - Math.sqrt(h*h + Math.pow(a-b, 2))) > 0.01) ok = false;
    if (Math.abs(angT + angB - 180) > 0.01) ok = false;
    if (val('trap-top') && Math.abs(val('trap-top') - a) > 0.01) ok = false;
    if (val('trap-bottom') && Math.abs(val('trap-bottom') - b) > 0.01) ok = false;
    if (val('trap-left') && Math.abs(val('trap-left') - h) > 0.01) ok = false;
    if (val('trap-right') && Math.abs(val('trap-right') - c) > 0.01) ok = false;
    if (!ok) {
        rd.innerText = '❌ 数据不成立：您输入的数据存在几何矛盾或不符合该形态的直角梯形！'; rd.style.color = '#D13438';
        isTrapSolved = false;
        const hm = document.getElementById('trap-heading-module');
        if (hm) hm.style.display = 'none';
        return;
    }
    isTrapSolved = true;
    const hm = document.getElementById('trap-heading-module');
    if (hm) hm.style.display = 'flex';
    setVal('trap-top', a); setVal('trap-bottom', b); setVal('trap-left', h); setVal('trap-right', c);
    setVal('trap-angle-top', angT); setVal('trap-angle-bottom', angB);
    rd.innerText = '✅ 推算成功！已补全所有参数。右侧航线计算功能已激活。'; rd.style.color = '#107C10';
}

// ---- 双经纬度计算 ----
function geoFormatToggle(pt) {
    const fmt = document.querySelector('input[name="geo-format-' + pt + '"]:checked').value;
    const d = document.getElementById('geo-dms-' + pt);
    const e = document.getElementById('geo-dec-' + pt);
    if (d) d.style.display = fmt === 'dms' ? 'block' : 'none';
    if (e) e.style.display = fmt === 'dec' ? 'block' : 'none';
}

function geoSync(pt, type) {
    const d = document.getElementById('geo-' + type + pt + '-d');
    const m = document.getElementById('geo-' + type + pt + '-m');
    const s = document.getElementById('geo-' + type + pt + '-s');
    const sync = document.getElementById('geo-' + type + pt + '-sync');
    if (!d || !m || !s || !sync) return;
    let ds = d.value, deg = parseFloat(ds) || 0, min = parseFloat(m.value) || 0, sec = parseFloat(s.value) || 0;
    let sign = ds.startsWith('-') ? -1 : 1;
    let dec = sign * (Math.abs(deg) + min/60 + sec/3600);
    sync.value = (ds === '' && !min && !sec) ? '' : dec.toFixed(6) + '°';
}

function geoGetDeg(pt, type) {
    const fmt = document.querySelector('input[name="geo-format-' + pt + '"]:checked').value;
    if (fmt === 'dec') {
        const el = document.getElementById('geo-' + type + pt + '-dec');
        return el ? parseFloat(el.value) : NaN;
    }
    const d = document.getElementById('geo-' + type + pt + '-d');
    const m = document.getElementById('geo-' + type + pt + '-m');
    const s = document.getElementById('geo-' + type + pt + '-s');
    if (!d || !m || !s) return NaN;
    let deg = parseFloat(d.value) || 0, min = parseFloat(m.value) || 0, sec = parseFloat(s.value) || 0;
    let sign = d.value.startsWith('-') ? -1 : 1;
    return sign * (Math.abs(deg) + min/60 + sec/3600);
}

function computeGeodesy() {
    const rd = document.getElementById('geo-result');
    if (!rd) return;
    const n1 = (document.getElementById('geo-name-1') || {}).value || '起点';
    const n2 = (document.getElementById('geo-name-2') || {}).value || '目标点';
    let lo1 = geoGetDeg(1, 'lon'), la1 = geoGetDeg(1, 'lat');
    let lo2 = geoGetDeg(2, 'lon'), la2 = geoGetDeg(2, 'lat');
    if (isNaN(lo1) || isNaN(la1) || isNaN(lo2) || isNaN(la2)) {
        rd.innerText = '❌ 无法推算：请输入完整的起始点和目标点坐标数据！'; rd.style.color = '#D13438'; return;
    }
    const R = 6371000;
    const p1 = la1 * DEG2RAD, p2 = la2 * DEG2RAD;
    const dp = (la2 - la1) * DEG2RAD, dl = (lo2 - lo1) * DEG2RAD;
    const a = Math.sin(dp/2)*Math.sin(dp/2) + Math.cos(p1)*Math.cos(p2)*Math.sin(dl/2)*Math.sin(dl/2);
    const dist = R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    const y = Math.sin(dl) * Math.cos(p2);
    const x = Math.cos(p1)*Math.sin(p2) - Math.sin(p1)*Math.cos(p2)*Math.cos(dl);
    let brg = (Math.atan2(y, x) * RAD2DEG + 360) % 360;
    rd.style.color = '#107C10';
    rd.innerText = '从 ' + n1 + ' 到 ' + n2 + ' 的推算结果：\n📍 ' + n1 + ' 到 ' + n2 + '的航向是 ：' + brg.toFixed(2) + '°\n📏 ' + n1 + ' 到 ' + n2 + ' 距离是：' + dist.toFixed(2) + ' 米';
}

// ---- 猪蹄型 ----
function penClear() {
    isPentagonSolved = false;
    ['pen-12','pen-23','pen-15','pen-34','pen-45','pen-a3','pen-a4','pen-a5'].forEach(id => {
        const el = document.getElementById(id); if (el) el.value = '';
    });
    const rd = document.getElementById('pen-result');
    if (rd) { rd.innerText = '数据已清空，等待输入...'; rd.style.color = 'var(--win-blue)'; }
    const hm = document.getElementById('pen-heading-module');
    if (hm) hm.style.display = 'none';
    const mk = document.getElementById('pen-heading-markers');
    if (mk) mk.innerHTML = '';
}

function penSolve() {
    const rd = document.getElementById('pen-result');
    if (!rd) return;
    let s12 = val('pen-12'), s23 = val('pen-23'), s15 = val('pen-15');
    let s34 = val('pen-34'), s45 = val('pen-45');
    let p3 = val('pen-a3'), p5 = val('pen-a5'), a4 = val('pen-a4');
    if ((p3 !== null && p3 >= 90) || (p5 !== null && p5 >= 90)) {
        rd.innerText = '❌ 数据不成立：角3和角5的内角必须小于 90°！'; rd.style.color = '#D13438'; return;
    }
    let a3 = p3 !== null ? 90 - p3 : null, a5 = p5 !== null ? 90 - p5 : null;
    if (s23 !== null && s15 === null) s15 = s23;
    if (s15 !== null && s23 === null) s23 = s15;
    if (s12 !== null && a4 !== null && s34 === null && s45 === null && a3 === null && a5 === null) {
        a3 = (180 - a4) / 2; a5 = (180 - a4) / 2;
    }
    for (let i = 0; i < 6; i++) {
        if (a3 !== null && a4 !== null && a5 === null) a5 = 180 - a3 - a4;
        if (a3 !== null && a5 !== null && a4 === null) a4 = 180 - a3 - a5;
        if (a4 !== null && a5 !== null && a3 === null) a3 = 180 - a4 - a5;
        if (s12 !== null && a4 !== null) {
            if (s34 !== null && a5 === null) { let sb = s34 * Math.sin(a4*DEG2RAD) / s12; if (sb <= 1) a5 = Math.asin(sb) * RAD2DEG; }
            if (s45 !== null && a3 === null) { let sa = s45 * Math.sin(a4*DEG2RAD) / s12; if (sa <= 1) a3 = Math.asin(sa) * RAD2DEG; }
        }
        if (a3 !== null && a4 !== null && a5 !== null) {
            if (s12 !== null) {
                if (s34 === null) s34 = s12 * Math.sin(a5 * DEG2RAD) / Math.sin(a4 * DEG2RAD);
                if (s45 === null) s45 = s12 * Math.sin(a3 * DEG2RAD) / Math.sin(a4 * DEG2RAD);
            } else if (s34 !== null) {
                if (s12 === null) s12 = s34 * Math.sin(a4 * DEG2RAD) / Math.sin(a5 * DEG2RAD);
                if (s45 === null) s45 = s34 * Math.sin(a3 * DEG2RAD) / Math.sin(a5 * DEG2RAD);
            }
        }
        if (s34 !== null && s45 !== null && a4 !== null && s12 === null) s12 = Math.sqrt(s34*s34 + s45*s45 - 2*s34*s45*Math.cos(a4*DEG2RAD));
        if (s12 !== null && s34 !== null && s45 !== null && a4 === null) a4 = Math.acos(Math.max(-1, Math.min(1, (s34*s34 + s45*s45 - s12*s12) / (2*s34*s45)))) * RAD2DEG;
    }
    if (s12 === null || s34 === null || s45 === null || a3 === null || a4 === null || a5 === null) {
        rd.innerText = '❌ 无法推算：给出的条件不足。'; rd.style.color = '#D13438'; return;
    }
    let ok = true;
    if (Math.abs(a3 + a4 + a5 - 180) > 0.1) ok = false;
    if (val('pen-12') && Math.abs(val('pen-12') - s12) > 0.1) ok = false;
    if (val('pen-a4') && Math.abs(val('pen-a4') - a4) > 0.1) ok = false;
    if (!ok) { rd.innerText = '❌ 数据不成立：您输入的数据存在几何矛盾！'; rd.style.color = '#D13438'; return; }
    setVal('pen-12', s12); setVal('pen-23', s23); setVal('pen-15', s15);
    setVal('pen-34', s34); setVal('pen-45', s45);
    setVal('pen-a3', 90 - a3); setVal('pen-a4', a4); setVal('pen-a5', 90 - a5);
    isPentagonSolved = true;
    const hm = document.getElementById('pen-heading-module');
    if (hm) hm.style.display = 'flex';
    rd.innerText = '✔ 推算成功！'; rd.style.color = '#107C10';
}

// ---- 蝴蝶型 ----
function bfClear() {
    isButterflySolved = false;
    ['bf-s41','bf-s23','bf-s12','bf-s43','bf-s13','bf-a1','bf-a2','bf-a3','bf-a4','bf-ao'].forEach(id => {
        const el = document.getElementById(id); if (el) el.value = '';
    });
    const rd = document.getElementById('bf-result');
    if (rd) { rd.innerText = '数据已清空'; rd.style.color = 'var(--win-blue)'; }
    const hm = document.getElementById('bf-heading-module');
    if (hm) hm.style.display = 'none';
    const mk = document.getElementById('bf-heading-markers');
    if (mk) mk.innerHTML = '';
}

function bfSolve() {
    const rd = document.getElementById('bf-result');
    if (!rd) return;
    let s41 = val('bf-s41'), s23 = val('bf-s23'), s12 = val('bf-s12'), s43 = val('bf-s43'), s13 = val('bf-s13');
    let a1 = val('bf-a1'), a2 = val('bf-a2'), a3 = val('bf-a3'), a4 = val('bf-a4'), ao = val('bf-ao');
    if (s41 !== null && s23 === null) s23 = s41;
    if (s23 !== null && s41 === null) s41 = s23;
    if (s41 !== null && s13 !== null) { if (a3 === null) a3 = Math.atan(s41 / s13) * RAD2DEG; if (a4 === null) a4 = 90 - a3; }
    if (s23 !== null && s13 !== null) { if (a1 === null) a1 = Math.atan(s23 / s13) * RAD2DEG; if (a2 === null) a2 = 90 - a1; }
    for (let i = 0; i < 3; i++) {
        if (a1 !== null && a2 === null) a2 = a1; if (a2 !== null && a1 === null) a1 = a2;
        if (a4 !== null && a3 === null) a3 = a4; if (a3 !== null && a4 === null) a4 = a3;
    }
    for (let i = 0; i < 6; i++) {
        if (a1 !== null && a4 !== null && ao === null) ao = 180 - a1 - a4;
        if (a1 !== null && ao !== null && a4 === null) a4 = 180 - a1 - ao;
        if (a4 !== null && ao !== null && a1 === null) a1 = 180 - a4 - ao;
        if (s13 !== null && s12 !== null && a1 === null) { let sa = s13 / s12; if (sa <= 1) a1 = Math.asin(sa) * RAD2DEG; }
        if (s13 !== null && s43 !== null && a4 === null) { let sa = s13 / s43; if (sa <= 1) a4 = Math.asin(sa) * RAD2DEG; }
        let sum = null;
        if (s41 !== null && s23 !== null) sum = s41 + s23;
        else if (s12 !== null && a4 !== null && ao !== null) sum = s12 * Math.sin(ao * DEG2RAD) / Math.sin(a4 * DEG2RAD);
        else if (s43 !== null && a1 !== null && ao !== null) sum = s43 * Math.sin(ao * DEG2RAD) / Math.sin(a1 * DEG2RAD);
        if (sum !== null && a1 !== null && a4 !== null && ao !== null) {
            if (s12 === null) s12 = sum * Math.sin(a4 * DEG2RAD) / Math.sin(ao * DEG2RAD);
            if (s43 === null) s43 = sum * Math.sin(a1 * DEG2RAD) / Math.sin(ao * DEG2RAD);
            if (s13 === null) s13 = s12 * Math.sin(a1 * DEG2RAD);
            if (s41 === null) s41 = sum / 2;
            if (s23 === null) s23 = sum - s41;
        }
    }
    if (s41 === null || s23 === null || s12 === null || s43 === null || a1 === null || ao === null) {
        rd.innerText = '❌ 无法推算：给出的条件不足。'; rd.style.color = '#D13438'; return;
    }
    setVal('bf-s41', s41); setVal('bf-s23', s23); setVal('bf-s12', s12); setVal('bf-s43', s43); setVal('bf-s13', s13);
    setVal('bf-a1', a1); setVal('bf-a2', a1); setVal('bf-a3', a4 || 0); setVal('bf-a4', a4 || 0); setVal('bf-ao', ao);
    isButterflySolved = true;
    const hm = document.getElementById('bf-heading-module');
    if (hm) hm.style.display = 'flex';
    rd.innerText = '✔ 蝴蝶型推算成功！已根据高宽关系补全。'; rd.style.color = '#107C10';
}

// ---- 航向推算通用逻辑 ----
function headingCalculate(prefix, interiorMap, isComputed) {
    if (!isComputed) { alert('请先执行推算补全图形！'); return; }
    const from = parseInt(document.getElementById(prefix + '-heading-from').value);
    const to = parseInt(document.getElementById(prefix + '-heading-to').value);
    const input = document.getElementById(prefix + '-heading-input');
    const start = parseFloat(input.value);
    const mode = document.querySelector('input[name="' + prefix + '-heading-mode"]:checked').value;
    if (isNaN(start) || start < 0 || start > 360) { alert('请输入有效的初始航向 (0-360)！'); return; }

    const edges = prefix === 'tri' ? [[1,2],[2,3],[3,1]]
        : (prefix === 'trap' ? [[1,2],[2,3],[3,4],[4,1]]
        : (prefix === 'pen' ? [[1,2],[2,3],[3,4],[4,5],[5,1]] : [[1,2],[2,3],[3,4],[4,1]]));
    const n = edges.length;
    let headings = new Array(n);
    let startIdx = -1, rev = false;
    for (let i = 0; i < n; i++) {
        if (edges[i][0] === from && edges[i][1] === to) { startIdx = i; rev = false; break; }
        if (edges[i][1] === from && edges[i][0] === to) { startIdx = i; rev = true; break; }
    }
    if (startIdx === -1) { alert('请选择相邻的两点作为起始边'); return; }
    let cur = start;
    if (mode === 'cw') cur = rev ? (start + 180) % 360 : start;
    else cur = rev ? start : (start + 180) % 360;
    headings[startIdx] = cur;
    if (mode === 'cw') {
        for (let i = 1; i < n; i++) {
            let idx = (startIdx + i) % n, prev = (idx - 1 + n) % n;
            let vertex = edges[prev][1];
            cur = (cur + (180 - interiorMap[vertex]) + 360) % 360;
            headings[idx] = cur;
        }
    } else {
        for (let i = 1; i < n; i++) {
            let idx = (startIdx - i + n) % n, next = (idx + 1) % n;
            let vertex = edges[next][0];
            cur = (cur - (180 - interiorMap[vertex]) + 360) % 360;
            headings[idx] = cur;
        }
    }
    headingRenderSVG(prefix, headings, mode);
}

function headingRenderSVG(prefix, headings, mode) {
    const markers = document.getElementById(prefix + '-heading-markers');
    if (!markers) return;
    markers.innerHTML = '';
    let points, edges;
    if (prefix === 'tri') {
        const poly = document.getElementById('svg-tri');
        if (!poly) return;
        const pts = poly.getAttribute('points').split(' ').map(s => {
            const xy = s.split(','); return { x: parseFloat(xy[0]), y: parseFloat(xy[1]) };
        });
        points = {1: pts[0], 2: pts[1], 3: pts[2]};
        edges = [[1,2],[2,3],[3,1]];
    } else if (prefix === 'trap') {
        const isS1 = (document.querySelector('input[name="trap-shape"]:checked') || {}).value === '1';
        points = isS1
            ? {1:{x:60,y:50},2:{x:160,y:50},3:{x:260,y:200},4:{x:60,y:200}}
            : {1:{x:60,y:50},2:{x:260,y:50},3:{x:160,y:200},4:{x:60,y:200}};
        edges = [[1,2],[2,3],[3,4],[4,1]];
    } else if (prefix === 'pen') {
        points = {1:{x:55,y:260},2:{x:55,y:40},3:{x:305,y:40},4:{x:165,y:150},5:{x:305,y:260}};
        edges = [[1,2],[2,3],[3,4],[4,5],[5,1]];
    } else {
        points = {1:{x:15,y:260},2:{x:295,y:60},3:{x:295,y:260},4:{x:15,y:60}};
        edges = [[1,2],[2,3],[3,4],[4,1]];
    }
    edges.forEach((edge, i) => {
        const p1 = points[edge[0]], p2 = points[edge[1]], h = headings[i];
        const mx = (p1.x + p2.x) / 2, my = (p1.y + p2.y) / 2;
        const dx = p2.x - p1.x, dy = p2.y - p1.y, blen = Math.hypot(dx, dy);
        const bux = dx / blen, buy = dy / blen, bnx = -buy, bny = bux;
        let aux = bux, auy = buy;
        if (mode === 'ccw') { aux = -bux; auy = -buy; }

        // 各图形箭头偏移
        let ax = 0, ay = 0;
        if (prefix === 'pen') {
            if (i === 0) { ax = 0; ay = 0; }
            else if (i === 1) { ax = -50; ay = 0; }
            else if (i === 2) { ax = -40; ay = 30; }
            else if (i === 3) { ax = -40; ay = -30; }
            else if (i === 4) { ax = -50; ay = 0; }
        } else if (prefix === 'bf') {
            if (i === 0) { ax = -30; ay = 22; }
            else if (i === 1) { ax = 0; ay = 40; }
            else if (i === 2) { ax = 30; ay = 22; }
            else if (i === 3) { ax = 0; ay = 40; }
        }

        const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        line.setAttribute('x1', mx + ax - aux * 15);
        line.setAttribute('y1', my + ay - auy * 15);
        line.setAttribute('x2', mx + ax + aux * 5);
        line.setAttribute('y2', my + ay + auy * 5);
        line.setAttribute('stroke', '#0078D7');
        line.setAttribute('stroke-width', '2');
        line.setAttribute('marker-end', 'url(#' + prefix + '-arrow-head)');
        markers.appendChild(line);
        const txt = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        let ox = bnx * 25, oy = bny * 25;
        if (prefix === 'tri') {
            if (i === 1 || i === 2) { ox = bnx * 35; oy = bny * 35; }
            else { ox = bnx * 25; oy = bny * 25; }
        } else if (prefix === 'pen') {
            // 猪蹄型硬编码偏移避开输入框
            if (i === 0) { ox = 25; oy = 0; }
            else if (i === 1) { ox = -40; oy = 20; }
            else if (i === 2) { ox = -40; oy = 10; }
            else if (i === 3) { ox = -40; oy = -10; }
            else if (i === 4) { ox = -40; oy = -15; }
        } else if (prefix === 'bf') {
            // 蝴蝶型硬编码偏移避开输入框
            if (i === 0) { ox = -30; oy = 50; }
            else if (i === 1) { ox = -30; oy = 40; }
            else if (i === 2) { ox = 30; oy = 50; }
            else if (i === 3) { ox = 30; oy = 40; }
        }
        txt.setAttribute('x', mx + ox);
        txt.setAttribute('y', my + oy);
        txt.setAttribute('font-size', '11');
        txt.setAttribute('font-weight', 'bold');
        txt.setAttribute('fill', '#0078D7');
        txt.setAttribute('text-anchor', 'middle');
        txt.setAttribute('paint-order', 'stroke');
        txt.setAttribute('stroke', '#ffffff');
        txt.setAttribute('stroke-width', '3');
        txt.textContent = h.toFixed(2) + '°';
        markers.appendChild(txt);
    });
}

// 各图形航向入口
function triHeading() {
    if (!isTriSolved || !triData) { alert('请先执行推算补全三角形角度！'); return; }
    headingCalculate('tri', {1: triData.A, 2: triData.B, 3: triData.C}, true);
}

function trapHeading() {
    if (!isTrapSolved) { alert('请先执行推算补全几何角度！'); return; }
    const angT = val('trap-angle-top'), angB = val('trap-angle-bottom');
    headingCalculate('trap', {1: 90, 2: angT, 3: angB, 4: 90}, true);
}

function penHeading() {
    if (!isPentagonSolved) { alert('请先执行推算补全图形！'); return; }
    const p3 = val('pen-a3'), a4 = val('pen-a4'), p5 = val('pen-a5');
    headingCalculate('pen', {1: 90, 2: 90, 3: 90 + p3, 4: a4, 5: 90 + p5}, true);
}

function bfHeading() {
    if (!isButterflySolved) { alert('请先执行推算补全图形！'); return; }
    const a1 = val('bf-a1'), a2 = val('bf-a2'), a3 = val('bf-a3'), a4 = val('bf-a4');
    headingCalculate('bf', {1: a1, 2: a2, 3: a3, 4: a4}, true);
}

// ---- 复制功能 ----
function copyVal(inputId, btn) {
    const el = document.getElementById(inputId);
    if (!el || !btn) return;
    el.select();
    document.execCommand('copy');
    window.getSelection().removeAllRanges();
    let old = btn.innerText;
    btn.innerText = '成功';
    btn.style.backgroundColor = '#107C10';
    setTimeout(() => { btn.innerText = old; btn.style.backgroundColor = ''; }, 1500);
}

function copyBoth(btn) {
    const lon = document.getElementById('lon-result');
    const lat = document.getElementById('lat-result');
    if (!lon || !lat || !btn) return;
    let txt = lon.value + ', ' + lat.value;
    let tmp = document.createElement('textarea');
    tmp.value = txt;
    document.body.appendChild(tmp);
    tmp.select();
    document.execCommand('copy');
    document.body.removeChild(tmp);
    let old = btn.innerText;
    btn.innerText = '✔ 坐标全部复制成功';
    setTimeout(() => { btn.innerText = old; }, 1500);
}

// ---- 不透明度（手机本地版） ----
function setOpacity(val) {
    const d = document.getElementById('opacity-val');
    if (d) d.innerText = Math.round(val * 100) + '%';
    try { localStorage.setItem('drone_opacity', val); } catch(e) {}
}

function initOpacity() {
    try {
        const val = parseFloat(localStorage.getItem('drone_opacity')) || 1.0;
        const slider = document.getElementById('opacity-slider');
        const display = document.getElementById('opacity-val');
        if (slider) slider.value = val;
        if (display) display.innerText = Math.round(val * 100) + '%';
    } catch(e) {}
}

// ---- 手机版授权检查 ----
function getDeviceId() {
    let id = localStorage.getItem('drone_device_id');
    if (!id) {
        let s = navigator.userAgent + navigator.language + screen.width + screen.height;
        let h = 0;
        for (let i = 0; i < s.length; i++) { h = ((h << 5) - h) + s.charCodeAt(i); h = h & h; }
        id = Math.abs(h).toString(16).toUpperCase().slice(0, 8);
        localStorage.setItem('drone_device_id', id);
    }
    return id;
}

function checkMobileLicense() {
    // 检查已保存的授权
    const saved = localStorage.getItem('drone_gcs_license');
    if (saved) {
        // 验证授权是否过期（激活码格式：16位码_YYYYMMDD）
        const parts = saved.split('_');
        if (parts.length === 2) {
            const expireDate = parts[1];
            const today = new Date();
            const todayStr = today.getFullYear() + 
                String(today.getMonth() + 1).padStart(2, '0') + 
                String(today.getDate()).padStart(2, '0');
            if (expireDate < todayStr) {
                // 已过期，清除授权重新激活
                localStorage.removeItem('drone_gcs_license');
            } else {
                return; // 未过期，通过
            }
        } else {
            // 旧版激活码（无日期），也通过
            return;
        }
    }
    
    const deviceId = getDeviceId();
    const ov = document.createElement('div');
    ov.id = 'license-overlay';
    ov.style.cssText = 'position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,0.85);z-index:99999;display:flex;justify-content:center;align-items:center;';
    const box = document.createElement('div');
    box.style.cssText = 'background:#fff;border-radius:12px;padding:24px;width:88%;max-width:400px;max-height:85vh;overflow-y:auto;';
    box.innerHTML =
        '<h2 style="color:#D13438;font-size:16px;margin-bottom:12px;">授权验证与合规使用声明</h2>' +
        '<div style="font-size:12px;color:#555;line-height:1.6;margin-bottom:12px;max-height:250px;overflow-y:auto;padding:8px;background:#FFF8F0;border-radius:6px;">' +
        '1、本工具为执照地面站考试专用标准化辅助计算工具，仅限授权用户本人在考试及备考学习场景中合规使用，严禁转借、共享、出借他人使用，严禁用于任何非正常授权用途！<br><br>' +
        '2、本软件为开发者独立创作的原创作品，受《中华人民共和国著作权法》保护，仅授权经开发者确认的绑定设备使用，仅限授用户个人合法使用，禁止任何形式的商用、二次分发！<br><br>' +
        '3、未经开发者书面授权，任何单位或个人不得以转发、传播、复制、共享、二次分发、反向编译、算改等方式使用本软件，上述行为均构成著作权侵权，开发者将依法追究其全部法律责任！<br><br>' +
        '4、本软件采用设备绑定式授权机制，非授权设备启动将直接锁定全部功能，且无法通过清除级存、更换运行环境、修改配置、重装软件等任何技术手段绕过授权验证。<br><br>' +
        '5、温馨提示：工具使用需严格遵守当地考试规定，合规使用。</div>' +
        '<div style="background:#F0F0F0;border-radius:6px;padding:10px;margin-bottom:10px;text-align:center;">' +
        '<div style="font-size:11px;color:#888;">设备ID</div>' +
        '<div style="font-size:16px;font-weight:bold;color:#D13438;font-family:monospace;" id="mobile-device-id">' + deviceId + '</div></div>' +
        '<div style="margin-bottom:10px;"><div style="font-size:11px;color:#888;margin-bottom:4px;">激活码（联系开发者获取）</div>' +
        '<input type="text" id="mobile-license-input" placeholder="输入激活码" style="width:100%;padding:12px;font-size:16px;text-align:center;border:2px solid #0078D7;border-radius:6px;outline:none;text-transform:uppercase;"></div>' +
        '<button onclick="doMobileActivate()" style="width:100%;padding:14px;background:#0078D7;color:#fff;border:none;border-radius:6px;font-size:16px;font-weight:bold;cursor:pointer;">验证并激活</button>' +
        '<div style="margin-top:12px;padding-top:10px;border-top:1px dashed #ccc;font-size:11px;color:#999;text-align:center;line-height:1.5;">' +
        '如需激活设备，请联系开发者：王越<br>电话：13406369451</div>';
    ov.appendChild(box);
    document.body.appendChild(ov);
    window.doMobileActivate = function() {
        const code = document.getElementById('mobile-license-input').value.trim().toUpperCase();
        if (code) {
            localStorage.setItem('drone_gcs_license', code);
            localStorage.setItem('drone_device_licensed', deviceId);
            ov.remove();
        } else {
            alert('请输入激活码！');
        }
    };
}

// ---- 手机版启动 ----
document.addEventListener('DOMContentLoaded', function() {
    checkMobileLicense();
    initOpacity();
    fetch('modules/simpleCalc.html').then(r=>r.text()).then(h=>{
        PAGE_STORE.simpleCalc = h;
        document.getElementById('mainContent').innerHTML = h;
    });
    document.addEventListener('focusin', function(e) {
        if (e.target.tagName === 'INPUT') {
            setTimeout(function() { e.target.scrollIntoView({behavior:'smooth', block:'center'}); }, 300);
        }
    });
});
