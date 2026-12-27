  /* ================= Utilitas bersama ================= */
  const App = { token: null, user: null };

  const store = {
    get(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { sessionStorage.setItem(k, v); } catch (e) { } },
    del(k) { try { sessionStorage.removeItem(k); } catch (e) { } }
  };

  async function gsr(fn, ...args) {
    if (window.SIMPEL_API_URL) {
      const resp = await fetch(window.SIMPEL_API_URL, {
        method: 'POST',
        redirect: 'follow',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ fn: fn, args: args })
      });
      if (!resp.ok) throw new Error('Server mengembalikan status HTTP ' + resp.status);
      const res = await resp.json();
      if (!res || res.ok === false) {
        throw new Error((res && res.error) ? res.error : 'Gagal menghubungi server SIMPEL.');
      }
      return res.data;
    }
    return new Promise((resolve, reject) => {
      if (typeof google === 'undefined' || !google.script || !google.script.run) {
        reject(new Error('URL API SIMPEL belum dikonfigurasi.'));
        return;
      }
      google.script.run.withSuccessHandler(resolve).withFailureHandler(reject)[fn](...args);
    });
  }

  function errMsg(e) {
    const m = (e && (e.message || e)) || 'Terjadi kesalahan.';
    return String(m).replace(/^(Error|Exception|ScriptError):\s*/i, '');
  }

  function pub(action, payload) { return gsr('publicCall', action, payload || {}); }

  async function adm(action, payload) {
    try {
      return await gsr('adminCall', App.token, action, payload || {});
    } catch (e) {
      if (errMsg(e).indexOf('AUTH_REQUIRED') !== -1) {
        Admin.sessionExpired();
        throw new Error('Sesi berakhir. Silakan masuk lagi.');
      }
      throw e;
    }
  }

  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));

  function esc(v) {
    return String(v === null || v === undefined ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  function fmtTgl(s) {
    if (!s) return '-';
    const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})(?:\s+(\d{2}:\d{2}))?/);
    if (!m) return esc(s);
    return `${+m[3]} ${BULAN[+m[2] - 1]} ${m[1]}${m[4] ? ', ' + m[4] : ''}`;
  }
  function fmtNum(n) { return Number(n || 0).toLocaleString('id-ID'); }
  function today() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  function firstOfMonth() { return today().slice(0, 8) + '01'; }
  function relTime(ts) {
    if (!ts) return '';
    const diff = Math.max(0, Date.now() - ts) / 1000;
    if (diff < 60) return 'baru saja';
    if (diff < 3600) return Math.floor(diff / 60) + ' menit lalu';
    if (diff < 86400) return Math.floor(diff / 3600) + ' jam lalu';
    return Math.floor(diff / 86400) + ' hari lalu';
  }

  function pillStatus(s) {
    const map = {
      'Menunggu': ['pill-menunggu', 'schedule'],
      'Disetujui': ['pill-disetujui', 'check_circle'],
      'Ditangguhkan': ['pill-ditangguhkan', 'pause_circle'],
      'Dibatalkan': ['pill-batal', 'cancel'],
      'Tersedia': ['pill-tersedia', ''],
      'Menipis': ['pill-menipis', ''],
      'Kosong': ['pill-kosong', '']
    };
    const m = map[s] || ['pill-menunggu', ''];
    return `<span class="pill ${m[0]}">${m[1] ? `<span class="ms">${m[1]}</span>` : ''}${esc(s)}</span>`;
  }

  function busy(btn, on, text) {
    if (!btn) return;
    if (on) {
      btn.dataset.html = btn.innerHTML;
      btn.disabled = true;
      btn.innerHTML = `<span class="spinner-border spinner-border-sm"></span> ${esc(text || 'Memproses...')}`;
    } else {
      btn.disabled = false;
      if (btn.dataset.html) btn.innerHTML = btn.dataset.html;
    }
  }

  /* Toast ringan */
  function toast(msg, type, opts) {
    opts = opts || {};
    const ico = { ok: 'check_circle', err: 'error', info: 'info', new: 'notifications_active' }[type || 'info'];
    const el = document.createElement('div');
    el.className = 't-item t-' + (type || 'info');
    el.innerHTML = `<span class="ms fill t-ico">${ico}</span>
      <div class="t-body">${opts.title ? `<strong>${esc(opts.title)}</strong>` : ''}${esc(msg)}
        ${opts.action ? `<div class="t-actions"><button class="btn btn-primary btn-sm">${esc(opts.action)}</button></div>` : ''}
      </div>
      <button class="t-close" aria-label="Tutup"><span class="ms">close</span></button>`;
    const close = () => { el.style.opacity = '0'; setTimeout(() => el.remove(), 200); };
    el.querySelector('.t-close').onclick = close;
    if (opts.action) el.querySelector('.t-actions .btn').onclick = () => { close(); opts.onAction && opts.onAction(); };
    $('#toastStack').appendChild(el);
    setTimeout(close, opts.duration || (type === 'new' ? 12000 : 4500));
  }

  function alertErr(e, title) {
    return Swal.fire({ icon: 'error', title: title || 'Belum berhasil', text: errMsg(e), confirmButtonText: 'Tutup' });
  }

  function confirmDlg(opts) {
    return Swal.fire(Object.assign({
      icon: 'warning', showCancelButton: true, confirmButtonText: 'Ya, lanjutkan', cancelButtonText: 'Batal',
      reverseButtons: true, focusCancel: true
    }, opts)).then(r => r.isConfirmed);
  }

  /* Pilihan barang dengan pencarian (Tom Select) */
  function produkOptionHtml(p) {
    return `<div class="opt-produk"><div>${esc(p.nama)}<small>${esc(p.kode)}</small></div>
      <span class="opt-stok ${p.stok <= 0 ? 'nol' : ''}">Stok: ${fmtNum(p.stok)}</span></div>`;
  }
  function makeProdukSelect(el, produk, onChange) {
    return new TomSelect(el, {
      options: produk.map(p => Object.assign({ value: p.kode, label: `${p.nama} (Stok: ${fmtNum(p.stok)})`, search: p.nama + ' ' + p.kode }, p)),
      valueField: 'value', labelField: 'label', searchField: ['search'],
      maxOptions: 60, maxItems: 1, create: false, placeholder: 'Ketik nama atau kode barang',
      render: {
        option: (d) => produkOptionHtml(d),
        item: (d) => `<div>${esc(d.label)}</div>`,
        no_results: () => '<div class="no-results p-2 muted">Barang tidak ditemukan</div>'
      },
      onChange: onChange || null
    });
  }
  function makeNamaSelect(el, names, onChange) {
    return new TomSelect(el, {
      options: names.map(n => ({ value: n, text: n })),
      maxOptions: 80, maxItems: 1, create: false, placeholder: el.getAttribute('placeholder') || 'Ketik untuk mencari nama',
      render: { no_results: () => '<div class="no-results p-2 muted">Nama tidak ditemukan</div>' },
      onChange: onChange || null
    });
  }

  /* Ekspor xlsx di browser */
  function downloadXlsx(filename, sheetName, headers, rows, titleRows) {
    const aoa = [];
    (titleRows || []).forEach(t => aoa.push([t]));
    if (titleRows && titleRows.length) aoa.push([]);
    aoa.push(headers);
    rows.forEach(r => aoa.push(r));
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = headers.map((h, i) => {
      const w = Math.max(String(h).length, ...rows.slice(0, 300).map(r => String(r[i] === null || r[i] === undefined ? '' : r[i]).length));
      return { wch: Math.min(Math.max(w + 2, 8), 60) };
    });
    if (titleRows && titleRows.length) {
      ws['!merges'] = titleRows.map((t, i) => ({ s: { r: i, c: 0 }, e: { r: i, c: headers.length - 1 } }));
    }
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, sheetName.substring(0, 31));
    XLSX.writeFile(wb, filename);
  }

  function setLogos() { $$('.js-logo').forEach(img => { img.src = CFG.logo; }); }

  /* ================= Mulai aplikasi ================= */
  document.addEventListener('DOMContentLoaded', async () => {
    setLogos();
    const saved = store.get('simpel_token');
    let masukAdmin = false;
    if (saved) {
      try {
        const r = await gsr('checkSession', saved);
        if (r && r.valid) {
          App.token = saved;
          App.user = r.user || { nama: CFG.defaultPj, role: 'superadmin' };
          masukAdmin = true;
        }
        else store.del('simpel_token');
      } catch (e) { /* abaikan, tampilkan portal */ }
    }
    if (masukAdmin) Admin.start();
    else Portal.start();
    const bl = $('#bootLoader');
    bl.style.opacity = '0';
    setTimeout(() => bl.remove(), 300);
  });
