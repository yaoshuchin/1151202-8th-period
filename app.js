'use strict';

(function () {
  const gateView = document.getElementById('gate-view');
  const appView = document.getElementById('app-view');
  const unlockForm = document.getElementById('unlock-form');
  const passwordInput = document.getElementById('password-input');
  const togglePwBtn = document.getElementById('toggle-pw-btn');
  const unlockBtn = document.getElementById('unlock-btn');
  const gateError = document.getElementById('gate-error');

  const metaInfo = document.getElementById('meta-info');
  const lockBtn = document.getElementById('lock-btn');
  const printBtn = document.getElementById('print-btn');
  const exportBtn = document.getElementById('export-btn');

  const countAttending = document.getElementById('count-attending');
  const countNone = document.getElementById('count-none');
  const countNotes = document.getElementById('count-notes');
  const countAll = document.getElementById('count-all');

  const statCards = Array.from(document.querySelectorAll('.stat-card'));
  const gradeTabs = Array.from(document.querySelectorAll('.tab-btn'));
  const viewBtns = Array.from(document.querySelectorAll('.toggle-btn'));
  const classChipsEl = document.getElementById('class-chips');
  const searchInput = document.getElementById('search-input');
  const filteredCountEl = document.getElementById('filtered-count');

  const tableSection = document.getElementById('table-section');
  const tableBody = document.getElementById('table-body');
  const emptyState = document.getElementById('empty-state');
  const cardsSection = document.getElementById('cards-section');

  const printTitle = document.getElementById('print-title');
  const printSubtitle = document.getElementById('print-subtitle');

  let dataset = null;
  let state = {
    statusFilter: 'attending', // 'attending' | 'none' | 'notes' | 'all'
    grade: 'all',              // 'all' | '7' | '8' | '9'
    classCode: 'all',          // 'all' | '701' ...
    search: '',
    view: 'table',             // 'table' | 'cards'
  };

  function b64ToBytes(b64) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  }

  async function decryptPayload(password, encObj) {
    if (!window.crypto || !window.crypto.subtle) {
      throw new Error('NO_WEB_CRYPTO');
    }
    const enc = new TextEncoder();
    const keyMaterial = await window.crypto.subtle.importKey(
      'raw',
      enc.encode(password),
      'PBKDF2',
      false,
      ['deriveKey']
    );

    const aesKey = await window.crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt: b64ToBytes(encObj.salt),
        iterations: encObj.iterations,
        hash: 'SHA-256',
      },
      keyMaterial,
      { name: 'AES-GCM', length: 256 },
      false,
      ['decrypt']
    );

    const decryptedBuf = await window.crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: b64ToBytes(encObj.iv),
      },
      aesKey,
      b64ToBytes(encObj.ct)
    );

    const jsonText = new TextDecoder().decode(decryptedBuf);
    return JSON.parse(jsonText);
  }

  function showGateError(msg) {
    gateError.textContent = msg;
    gateError.hidden = false;
  }

  function hideGateError() {
    gateError.hidden = true;
    gateError.textContent = '';
  }

  togglePwBtn.addEventListener('click', () => {
    const isPw = passwordInput.type === 'password';
    passwordInput.type = isPw ? 'text' : 'password';
    togglePwBtn.textContent = isPw ? '隱藏' : '顯示';
  });

  unlockForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideGateError();
    const pw = passwordInput.value.trim();
    if (!pw) {
      showGateError('請輸入存取密碼');
      return;
    }

    if (window.location.protocol === 'file:') {
      showGateError('請透過 GitHub Pages 網址（https://yaoshuchin.github.io/1151202-8th-period/）開啟，本機直接雙擊 HTML 檔會被瀏覽器安全政策阻擋讀取資料。');
      return;
    }

    unlockBtn.disabled = true;
    unlockBtn.textContent = '解密驗證中...';

    try {
      let encObj;
      try {
        const resp = await fetch('data.enc.json', { cache: 'no-store' });
        if (!resp.ok) {
          throw new Error('FETCH_FAILED');
        }
        encObj = await resp.json();
      } catch (fetchErr) {
        throw new Error('FETCH_FAILED');
      }

      let data;
      try {
        data = await decryptPayload(pw, encObj);
      } catch (cryptoErr) {
        if (cryptoErr && cryptoErr.message === 'NO_WEB_CRYPTO') {
          throw cryptoErr;
        }
        throw new Error('DECRYPT_FAILED');
      }

      dataset = data;
      passwordInput.value = '';
      enterApp();
    } catch (err) {
      if (err && err.message === 'NO_WEB_CRYPTO') {
        showGateError('目前瀏覽環境不支援安全解密，請使用 HTTPS 或 localhost 開啟。');
      } else if (err && err.message === 'FETCH_FAILED') {
        showGateError('無法讀取加密資料檔，請確認網路連線或重新整理頁面。');
      } else if (err && err.message === 'DECRYPT_FAILED') {
        showGateError('密碼錯誤，無法解密資料（請注意英文大小寫）。');
      } else {
        showGateError('系統發生預期外錯誤，請重新整理後再試。');
      }
    } finally {
      unlockBtn.disabled = false;
      unlockBtn.textContent = '驗證並解密名單';
    }
  });

  function enterApp() {
    gateView.hidden = true;
    appView.hidden = false;
    metaInfo.textContent = `資料基準日：${dataset.generatedAt} ｜ 僅限校內公務查詢使用`;

    const students = dataset.students;
    countAttending.textContent = String(students.filter((s) => s.status === 'attending').length);
    countNone.textContent = String(students.filter((s) => s.status === 'none').length);
    countNotes.textContent = String(students.filter((s) => s.notes.length > 0).length);
    countAll.textContent = String(students.length);

    renderClassChips();
    render();
  }

  lockBtn.addEventListener('click', () => {
    dataset = null;
    tableBody.textContent = '';
    cardsSection.textContent = '';
    searchInput.value = '';
    state.search = '';
    appView.hidden = true;
    gateView.hidden = false;
    passwordInput.focus();
  });

  statCards.forEach((card) => {
    card.addEventListener('click', () => {
      statCards.forEach((c) => c.classList.remove('active'));
      card.classList.add('active');
      state.statusFilter = card.dataset.statusFilter;
      renderClassChips();
      render();
    });
  });

  gradeTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      gradeTabs.forEach((t) => t.classList.remove('active'));
      tab.classList.add('active');
      state.grade = tab.dataset.grade;
      state.classCode = 'all';
      renderClassChips();
      render();
    });
  });

  viewBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      viewBtns.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.view = btn.dataset.view;
      render();
    });
  });

  searchInput.addEventListener('input', () => {
    state.search = searchInput.value.trim().toLowerCase();
    render();
  });

  function matchesStatus(s) {
    if (state.statusFilter === 'attending') return s.status === 'attending';
    if (state.statusFilter === 'none') return s.status === 'none';
    if (state.statusFilter === 'notes') return s.notes.length > 0;
    return true;
  }

  function getFilteredStudents() {
    if (!dataset) return [];
    return dataset.students.filter((s) => {
      if (!matchesStatus(s)) return false;
      if (state.grade !== 'all' && s.grade !== state.grade) return false;
      if (state.classCode !== 'all' && s.classCode !== state.classCode) return false;
      if (state.search) {
        const q = state.search;
        const hit =
          s.name.toLowerCase().includes(q) ||
          s.id.toLowerCase().includes(q) ||
          s.classCode.includes(q) ||
          s.seat.includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }

  function renderClassChips() {
    if (!dataset) return;
    classChipsEl.textContent = '';

    const baseList = dataset.students.filter((s) => {
      if (!matchesStatus(s)) return false;
      if (state.grade !== 'all' && s.grade !== state.grade) return false;
      return true;
    });

    const classCounts = new Map();
    for (const s of baseList) {
      classCounts.set(s.classCode, (classCounts.get(s.classCode) || 0) + 1);
    }

    const allBtn = document.createElement('button');
    allBtn.type = 'button';
    allBtn.className = `chip-btn${state.classCode === 'all' ? ' active' : ''}`;
    allBtn.textContent = `全部班級 (${baseList.length})`;
    allBtn.addEventListener('click', () => {
      state.classCode = 'all';
      renderClassChips();
      render();
    });
    classChipsEl.appendChild(allBtn);

    const sortedClasses = Array.from(classCounts.keys()).sort((a, b) => Number(a) - Number(b));
    for (const cls of sortedClasses) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `chip-btn${state.classCode === cls ? ' active' : ''}`;
      btn.textContent = `${cls} (${classCounts.get(cls)})`;
      btn.addEventListener('click', () => {
        state.classCode = cls;
        renderClassChips();
        render();
      });
      classChipsEl.appendChild(btn);
    }
  }

  function statusLabel(status) {
    if (status === 'attending') return '有上第8節';
    if (status === 'none') return '不上第8節';
    return '待確認';
  }

  function statusBadgeClass(status) {
    if (status === 'attending') return 'badge badge-attending';
    if (status === 'none') return 'badge badge-none';
    return 'badge badge-pending';
  }

  function render() {
    const list = getFilteredStudents();
    filteredCountEl.textContent = String(list.length);

    const statusTextMap = {
      attending: '有上第8節名單',
      none: '不上第8節名單',
      notes: '備註 / 待核對名單',
      all: '全校學生名單',
    };
    const gradeText = state.grade === 'all' ? '全部年級' : `${state.grade}年級`;
    const classText = state.classCode === 'all' ? '全部班級' : `${state.classCode}班`;
    printTitle.textContent = `115上 第八節課後學藝活動 — ${statusTextMap[state.statusFilter]}`;
    printSubtitle.textContent = `範圍：${gradeText} / ${classText} ｜ 共 ${list.length} 人`;

    if (state.view === 'table') {
      tableSection.hidden = false;
      cardsSection.hidden = true;
      renderTable(list);
    } else {
      tableSection.hidden = true;
      cardsSection.hidden = false;
      renderCards(list);
    }
  }

  function renderTable(list) {
    tableBody.textContent = '';
    if (list.length === 0) {
      emptyState.hidden = false;
      return;
    }
    emptyState.hidden = true;

    const frag = document.createDocumentFragment();
    for (const s of list) {
      const tr = document.createElement('tr');

      const tdClass = document.createElement('td');
      tdClass.textContent = s.classCode;
      tr.appendChild(tdClass);

      const tdSeat = document.createElement('td');
      tdSeat.textContent = s.seat;
      tr.appendChild(tdSeat);

      const tdId = document.createElement('td');
      tdId.textContent = s.id;
      tr.appendChild(tdId);

      const tdName = document.createElement('td');
      tdName.textContent = s.name;
      tr.appendChild(tdName);

      const tdStatus = document.createElement('td');
      const badge = document.createElement('span');
      badge.className = statusBadgeClass(s.status);
      badge.textContent = statusLabel(s.status);
      tdStatus.appendChild(badge);
      tr.appendChild(tdStatus);

      const tdFee = document.createElement('td');
      tdFee.textContent = s.fee > 0 ? `$${s.fee.toLocaleString()}` : '$0';
      tr.appendChild(tdFee);

      const tdNotes = document.createElement('td');
      if (s.notes.length > 0) {
        for (const n of s.notes) {
          const tag = document.createElement('span');
          tag.className = 'note-tag';
          tag.textContent = n;
          tdNotes.appendChild(tag);
        }
      } else {
        tdNotes.textContent = '—';
      }
      tr.appendChild(tdNotes);

      frag.appendChild(tr);
    }
    tableBody.appendChild(frag);
  }

  function renderCards(list) {
    cardsSection.textContent = '';
    if (list.length === 0) {
      const p = document.createElement('p');
      p.className = 'empty-state';
      p.textContent = '沒有符合條件的學生資料。';
      cardsSection.appendChild(p);
      return;
    }

    const byClass = new Map();
    for (const s of list) {
      if (!byClass.has(s.classCode)) byClass.set(s.classCode, []);
      byClass.get(s.classCode).push(s);
    }

    const frag = document.createDocumentFragment();
    const sortedClasses = Array.from(byClass.keys()).sort((a, b) => Number(a) - Number(b));

    for (const cls of sortedClasses) {
      const students = byClass.get(cls);
      const card = document.createElement('article');
      card.className = 'class-card';

      const header = document.createElement('div');
      header.className = 'class-card-header';

      const title = document.createElement('span');
      title.className = 'class-card-title';
      title.textContent = `${cls} 班`;

      const count = document.createElement('span');
      count.className = 'class-card-count';
      count.textContent = `${students.length} 人`;

      header.appendChild(title);
      header.appendChild(count);
      card.appendChild(header);

      const pillList = document.createElement('div');
      pillList.className = 'student-pill-list';

      for (const s of students) {
        const pill = document.createElement('span');
        let extraCls = '';
        if (s.status === 'none') extraCls = ' is-none';
        else if (s.status === 'pending') extraCls = ' is-pending';
        pill.className = `student-pill${extraCls}`;

        const seatSpan = document.createElement('span');
        seatSpan.className = 'seat-num';
        seatSpan.textContent = s.seat;

        const nameSpan = document.createElement('span');
        nameSpan.textContent = s.name;

        pill.appendChild(seatSpan);
        pill.appendChild(nameSpan);
        pillList.appendChild(pill);
      }

      card.appendChild(pillList);
      frag.appendChild(card);
    }

    cardsSection.appendChild(frag);
  }

  printBtn.addEventListener('click', () => {
    window.print();
  });

  exportBtn.addEventListener('click', () => {
    const list = getFilteredStudents();
    const headers = ['年班', '座號', '學號', '姓名', '第8節狀態', '學藝活動費', '備註'];
    const rows = [headers.join(',')];

    for (const s of list) {
      const vals = [
        s.classCode,
        s.seat,
        s.id,
        s.name,
        statusLabel(s.status),
        String(s.fee),
        s.notes.join(' / '),
      ].map((v) => `"${String(v).replace(/"/g, '""')}"`);
      rows.push(vals.join(','));
    }

    const csvContent = '\uFEFF' + rows.join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `115上第八節名單_${state.statusFilter}_${state.grade}_${state.classCode}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  });
})();
