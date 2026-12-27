  /* ================= Panel pengelola ================= */
  const VIEW_TITLE = {
    dashboard: 'Dashboard', permintaan: 'Permintaan Barang', produk: 'Daftar Barang', masuk: 'Barang Masuk',
    keluar: 'Barang Keluar', opname: 'Stok Opname', lapopname: 'Laporan Stok Opname', kartustok: 'Kartu Stok',
    kelola: 'Pegawai & Admin'
  };
  const POLL_MS = 20000;

  function loadingRow(cols, text) {
    return `<tr class="loading-row"><td colspan="${cols}"><span class="spin"></span> <span class="ms-2">${esc(text || 'Memuat data...')}</span></td></tr>`;
  }
  function emptyRow(cols, title, sub) {
    return `<tr><td colspan="${cols}"><div class="empty"><span class="ms">inbox</span><b>${esc(title)}</b>${esc(sub || '')}</div></td></tr>`;
  }
  function renderFoot(el, res, cb) {
    const from = res.total ? (res.page - 1) * res.size + 1 : 0;
    const to = Math.min(res.page * res.size, res.total);
    el.innerHTML = `<span>${res.total ? `Menampilkan ${fmtNum(from)} sampai ${fmtNum(to)} dari ${fmtNum(res.total)} data` : 'Tidak ada data'}</span>
      <div class="pager">
        <button class="btn btn-ghost btn-sm" data-p="${res.page - 1}" ${res.page <= 1 ? 'disabled' : ''} aria-label="Halaman sebelumnya"><span class="ms">chevron_left</span></button>
        <span class="tnum">${res.page} / ${res.pages}</span>
        <button class="btn btn-ghost btn-sm" data-p="${res.page + 1}" ${res.page >= res.pages ? 'disabled' : ''} aria-label="Halaman berikutnya"><span class="ms">chevron_right</span></button>
      </div>`;
    $$('[data-p]', el).forEach(b => b.onclick = () => cb(Number(b.dataset.p)));
  }
  function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms || 300); }; }
  function fillSelect(el, list, placeholder) {
    el.innerHTML = (placeholder !== undefined ? `<option value="">${esc(placeholder)}</option>` : '') +
      list.map(v => `<option value="${esc(v)}">${esc(v)}</option>`).join('');
  }
  function getPj() { return (App.user && App.user.nama) || store.get('simpel_pj') || CFG.defaultPj || ''; }
  function setPj(v) { if (v) store.set('simpel_pj', v); }
  function isSuperAdmin() { return !!(App.user && App.user.role === 'superadmin'); }

  const Admin = {
    bound: false,
    view: null,
    lookup: [],
    lookupMap: {},
    pegawai: [],
    gudang: [],
    selects: {},
    pollTimer: null,
    notif: null,
    audio: null,
    refsReady: null,

    start() {
      $('#portal').classList.add('hidden');
      $('#admin').classList.remove('hidden');
      if (!this.bound) this.bind();
      this.applyRoleUi();
      this.refsReady = this.loadRefs().catch(e => { alertErr(e, 'Daftar barang dan pegawai gagal dimuat'); });
      let savedView = store.get('simpel_view') || 'dashboard';
      if (savedView === 'kelola' && !isSuperAdmin()) savedView = 'dashboard';
      this.go(savedView);
      this.startPolling();
    },

    applyRoleUi() {
      const superAdm = isSuperAdmin();
      $$('.super-only').forEach(el => el.classList.toggle('hidden', !superAdm));
      const u = App.user || { nama: CFG.defaultPj, role: 'superadmin' };
      const nm = $('#sbUserName'), rl = $('#sbUserRole');
      if (nm) nm.textContent = u.nama || CFG.defaultPj;
      if (rl) rl.textContent = u.role === 'superadmin' ? 'Super Admin' : 'Pengelola';
    },

    bind() {
      this.bound = true;
      $$('.sb-link[data-view], .adm-bnav-item[data-view], .adm-sheet-item[data-view]').forEach(b => b.onclick = () => this.go(b.dataset.view));
      window.addEventListener('scroll', () => $('#topbar').classList.toggle('scrolled', window.scrollY > 4));
      document.addEventListener('visibilitychange', () => { if (!document.hidden && App.token) this.pollNotif(); });
      document.addEventListener('click', () => this.unlockAudio(), { once: true });

      $('#pSearch').addEventListener('input', debounce(() => { Admin.Produk.st.search = $('#pSearch').value; Admin.Produk.load(1); }));
      $('#pStatus').onchange = () => { Admin.Produk.st.status = $('#pStatus').value; Admin.Produk.load(1); };
      $('#pfKode').addEventListener('input', debounce(() => Admin.Produk.autoJenis(), 400));

      $('#mSearch').addEventListener('input', debounce(() => { Admin.Masuk.st.search = $('#mSearch').value; Admin.Masuk.load(1); }));
      $('#mFilter').onchange = () => { Admin.Masuk.st.gudang = $('#mFilter').value; Admin.Masuk.load(1); };
      $('#kSearch').addEventListener('input', debounce(() => { Admin.Keluar.st.search = $('#kSearch').value; Admin.Keluar.load(1); }));
      $('#kFilter').onchange = () => { Admin.Keluar.st.gudang = $('#kFilter').value; Admin.Keluar.load(1); };
      $('#kJumlah').addEventListener('input', () => Admin.Keluar.info());
      $('#oSearch').addEventListener('input', debounce(() => { Admin.Opname.st.search = $('#oSearch').value; Admin.Opname.load(1); }));
      $('#oFilter').onchange = () => { Admin.Opname.st.filter = $('#oFilter').value; Admin.Opname.load(1); };
      $('#oFisik').addEventListener('input', () => Admin.Opname.calc());
      $('#reqSearch').addEventListener('input', debounce(() => { Admin.Permintaan.st.search = $('#reqSearch').value.trim().toLowerCase(); Admin.Permintaan.st.page = 1; Admin.Permintaan.render(); }, 200));
      $$('#chartSeg button').forEach(b => b.onclick = () => {
        $$('#chartSeg button').forEach(x => x.classList.toggle('active', x === b));
        Admin.Dashboard.mode = b.dataset.mode; Admin.Dashboard.drawTrx();
      });
      $$('#tgChips .chip').forEach(c => c.onclick = () => { $('#tgAlasan').value = c.textContent + '.'; $('#tgAlasan').focus(); });
      $$('#btChips .chip').forEach(c => c.onclick = () => { $('#btAlasan').value = c.textContent + '.'; $('#btAlasan').focus(); });
      const pegSearch = $('#pegSearch');
      if (pegSearch) pegSearch.addEventListener('input', debounce(() => Admin.Kelola.renderPegawai(), 180));

      const t = today();
      ['#mTgl', '#kTgl', '#oTgl', '#loSelesai', '#ksSelesai'].forEach(s => { $(s).value = t; });
      ['#loMulai', '#ksMulai'].forEach(s => { $(s).value = firstOfMonth(); });
    },

    async loadRefs(force) {
      const [lookup, pegawai, gudang] = await Promise.all([
        adm('lookupProduk'), (this.pegawai.length && !force) ? this.pegawai : adm('pegawai'), (this.gudang.length && !force) ? this.gudang : adm('gudang')
      ]);
      this.setLookup(lookup);
      this.pegawai = pegawai;
      this.gudang = gudang;
      if (!this.selects.m) this.buildSelects();
    },

    setLookup(list) {
      this.lookup = list;
      this.lookupMap = {};
      list.forEach(p => { this.lookupMap[p.kode] = p; });
    },

    async refreshLookup() {
      try {
        this.setLookup(await adm('lookupProduk'));
        ['m', 'k', 'o', 'ks'].forEach(k => {
          const ts = this.selects[k];
          if (!ts) return;
          const val = ts.getValue();
          ts.clearOptions();
          ts.addOptions(this.lookup.map(p => Object.assign({ value: p.kode, label: `${p.nama} (Stok: ${fmtNum(p.stok)})`, search: p.nama + ' ' + p.kode }, p)));
          if (val) ts.setValue(val, true);
        });
      } catch (e) { /* biarkan */ }
    },

    buildSelects() {
      this.selects.m = makeProdukSelect($('#mBarang'), this.lookup, () => Admin.Masuk.info());
      this.selects.k = makeProdukSelect($('#kBarang'), this.lookup, () => Admin.Keluar.onBarang());
      this.selects.o = makeProdukSelect($('#oBarang'), this.lookup, () => Admin.Opname.onBarang());
      this.selects.ks = makeProdukSelect($('#ksBarang'), this.lookup);
      const namaOpts = (el) => new TomSelect(el, {
        options: this.pegawai.map(n => ({ value: n, text: n })), maxItems: 1, maxOptions: 80,
        create: true, persist: false, createOnBlur: true, placeholder: 'Ketik nama pegawai',
        render: { option_create: (d) => `<div class="create p-2">Pakai nama "<b>${esc(d.input)}</b>"</div>` }
      });
      this.selects.kp = namaOpts($('#kPenerima'));
      this.selects.tp = namaOpts($('#tePenerima'));
      fillSelect($('#mGudang'), this.gudang, 'Pilih gudang');
      fillSelect($('#kGudang'), this.gudang, 'Pilih gudang');
      fillSelect($('#teGudang'), this.gudang);
      fillSelect($('#mFilter'), this.gudang, 'Semua gudang');
      fillSelect($('#kFilter'), this.gudang, 'Semua gudang');
      $('#kPj').value = getPj();
      $('#oPetugas').value = getPj();
    },

    go(view, opts) {
      if (!VIEW_TITLE[view]) view = 'dashboard';
      this.view = view;
      store.set('simpel_view', view);
      $$('.sb-link[data-view]').forEach(b => b.classList.toggle('active', b.dataset.view === view));
      $$('.adm-sheet-item[data-view]').forEach(b => b.classList.toggle('active', b.dataset.view === view));
      const isTx = view === 'masuk' || view === 'keluar';
      const isMore = view === 'opname' || view === 'lapopname' || view === 'kartustok';
      $$('.adm-bnav-item').forEach(b => {
        const active = b.dataset.group === 'transaksi' ? isTx
          : b.dataset.group === 'lainnya' ? isMore
          : b.dataset.view === view;
        b.classList.toggle('active', active);
      });
      $$('.view').forEach(v => v.classList.toggle('active', v.dataset.view === view));
      $('#viewTitle').textContent = VIEW_TITLE[view];
      this.toggleSidebar(false);
      this.toggleSheet(false);
      const dd = bootstrap.Dropdown.getInstance($('#bellBtn'));
      if (dd) dd.hide();
      window.scrollTo(0, 0);
      const mod = {
        dashboard: Admin.Dashboard, permintaan: Admin.Permintaan, produk: Admin.Produk, masuk: Admin.Masuk,
        keluar: Admin.Keluar, opname: Admin.Opname, lapopname: null, kartustok: null, kelola: Admin.Kelola
      }[view];
      if (view === 'kelola' && !isSuperAdmin()) {
        toast('Menu ini khusus Super Admin.', 'err');
        this.go('dashboard');
        return;
      }
      if (mod && mod.enter) mod.enter(opts || {});
    },

    openMyPw() {
      $('#mpOld').value = '';
      $('#mpNew').value = '';
      $('#mpConf').value = '';
      bootstrap.Modal.getOrCreateInstance($('#mdlMyPw')).show();
      setTimeout(() => $('#mpOld').focus(), 200);
    },

    async saveMyPw(ev) {
      ev.preventDefault();
      const oldPassword = $('#mpOld').value;
      const newPassword = $('#mpNew').value;
      const conf = $('#mpConf').value;
      if (newPassword.length < 6) { toast('Password baru minimal 6 karakter.', 'err'); return; }
      if (newPassword !== conf) { toast('Konfirmasi password baru tidak sama.', 'err'); $('#mpConf').focus(); return; }
      const btn = $('#mpBtn');
      busy(btn, true, 'Menyimpan...');
      try {
        const r = await adm('changeMyPassword', { oldPassword, newPassword });
        bootstrap.Modal.getInstance($('#mdlMyPw')).hide();
        toast(r.message, 'ok');
      } catch (e) { alertErr(e); }
      finally { busy(btn, false); }
    },

    toggleSidebar(open) { $('#admin').classList.toggle('sb-open', !!open); },
    toggleSheet(open) { $('#admin').classList.toggle('sheet-open', !!open); },

    sessionExpired() {
      if (!App.token) return;
      this.stop();
      Portal.start();
      Portal.show('login');
      toast('Sesi sudah berakhir. Masukkan password lagi untuk melanjutkan.', 'info');
    },

    stop() {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
      App.token = null;
      store.del('simpel_token');
    },

    async logout() {
      const t = App.token;
      this.stop();
      try { await gsr('logout', t); } catch (e) { }
      Portal.start();
      toast('Kamu sudah keluar dari panel pengelola.', 'ok');
    },

    /* ---------- Notifikasi ---------- */
    startPolling() {
      clearInterval(this.pollTimer);
      this.pollNotif(true);
      this.pollTimer = setInterval(() => this.pollNotif(), POLL_MS);
    },

    async pollNotif(first) {
      if (!App.token) return;
      try { this.applyNotif(await adm('notif'), first); } catch (e) { /* coba lagi di putaran berikutnya */ }
    },

    applyNotif(n, first) {
      this.notif = n;
      const total = n.total;
      const badge = $('#navBadge'), dot = $('#bellDot'), bnav = $('#bnavBadge');
      const txt = total > 99 ? '99+' : total;
      badge.textContent = txt;
      dot.textContent = txt;
      if (bnav) { bnav.textContent = txt; bnav.classList.toggle('hidden', !total); }
      badge.classList.toggle('hidden', !total);
      dot.classList.toggle('hidden', !total);

      const sumParts = [];
      if (n.menunggu) sumParts.push(`${n.menunggu} menunggu`);
      if (n.ditangguhkan) sumParts.push(`${n.ditangguhkan} ditangguhkan`);
      $('#notifSum').textContent = sumParts.join(' · ');
      const sisaTangguh = Math.max(0, (n.ditangguhkan || 0) - (n.siap || 0));
      $('#notifList').innerHTML = (n.latest.length ? n.latest.map(x => `
        <div class="notif-item" data-no="${esc(x.no)}">
          <span class="dot"></span>
          <div><b>${esc(x.nama)}</b><span>${esc(x.barang)}, ${fmtNum(x.jumlah)} ${esc(x.satuan)}. ${relTime(x.ts)}</span></div>
        </div>`).join('') : `<div class="px-3 pb-2 small muted">Tidak ada permintaan yang menunggu.</div>`) +
        (n.siap ? `<div class="notif-item" data-tab="Ditangguhkan"><span class="ms" style="color:var(--g700)">inventory</span>
          <div><b>${n.siap} permintaan ditangguhkan sudah bisa dipenuhi</b><span>Stoknya sudah cukup. Setujui sekarang.</span></div></div>` : '') +
        (sisaTangguh ? `<div class="notif-item" data-tab="Ditangguhkan"><span class="ms" style="color:var(--amber-ink)">pause_circle</span>
          <div><b>${sisaTangguh} permintaan masih ditangguhkan</b><span>Menunggu stok tersedia atau penyesuaian barang.</span></div></div>` : '');
      $$('#notifList .notif-item').forEach(el => el.onclick = () => {
        Admin.Permintaan.st.tab = el.dataset.tab || 'Menunggu';
        if (el.dataset.no) { Admin.Permintaan.st.search = el.dataset.no.toLowerCase(); $('#reqSearch').value = el.dataset.no; }
        this.go('permintaan');
      });

      const maxTs = n.latest.reduce((m, x) => Math.max(m, x.ts), 0);
      const seen = Number(store.get('simpel_seen') || 0);
      if (first && !seen) {
        store.set('simpel_seen', String(maxTs || Date.now()));
        if (n.menunggu) toast(`${n.menunggu} permintaan menunggu persetujuan.`, 'new', { title: 'Ada permintaan barang', action: 'Lihat', onAction: () => this.go('permintaan') });
        return;
      }
      const baru = n.latest.filter(x => x.ts > seen);
      if (baru.length) {
        store.set('simpel_seen', String(maxTs));
        const msg = baru.length === 1
          ? `${baru[0].nama} meminta ${baru[0].barang} (${fmtNum(baru[0].jumlah)} ${baru[0].satuan}).`
          : `${baru.length} barang baru diminta, terbaru dari ${baru[0].nama}.`;
        toast(msg, 'new', { title: 'Permintaan baru masuk', action: 'Proses', onAction: () => { Admin.Permintaan.st.tab = 'Menunggu'; this.go('permintaan'); } });
        this.ring();
        if (this.view === 'permintaan') Admin.Permintaan.load(true);
        if (this.view === 'dashboard') Admin.Dashboard.load();
      }
    },

    ring() {
      const b = $('#bellBtn');
      b.classList.remove('ring'); void b.offsetWidth; b.classList.add('ring');
      this.ding();
    },

    unlockAudio() {
      try { this.audio = this.audio || new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { }
    },

    ding() {
      const ctx = this.audio;
      if (!ctx) return;
      try {
        if (ctx.state === 'suspended') ctx.resume();
        [[880, 0], [1320, 0.12]].forEach(([f, d]) => {
          const o = ctx.createOscillator(), g = ctx.createGain();
          o.type = 'sine'; o.frequency.value = f;
          g.gain.setValueAtTime(0.0001, ctx.currentTime + d);
          g.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + d + 0.02);
          g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + d + 0.35);
          o.connect(g); g.connect(ctx.destination);
          o.start(ctx.currentTime + d); o.stop(ctx.currentTime + d + 0.4);
        });
      } catch (e) { }
    },

    /* ---------- Ekspor ---------- */
    async exportType(type, btn) {
      busy(btn, true, 'Menyiapkan...');
      try {
        const d = await adm('exportData', { type });
        if (!d.rows.length) { toast('Belum ada data untuk diekspor.', 'info'); return; }
        downloadXlsx(`${d.sheet.replace(/\s+/g, '_')}_${today()}.xlsx`, d.sheet, d.headers, d.rows);
        toast(`${fmtNum(d.rows.length)} baris diekspor ke Excel.`, 'ok');
      } catch (e) { alertErr(e, 'Ekspor gagal'); }
      finally { busy(btn, false); }
    },

    /* ---------- Edit transaksi (masuk & keluar) ---------- */
    trxEdit: null,
    openTrxEdit(kind, item) {
      this.trxEdit = { kind, item };
      $('#teTitle').textContent = kind === 'masuk' ? 'Edit barang masuk' : 'Edit barang keluar';
      $('#teBarang').textContent = item.nama;
      $('#teKode').textContent = item.kode;
      $('#teTgl').value = item.tanggal || today();
      $('#teJumlah').value = item.jumlah;
      $('#teGudang').value = item.gudang;
      $$('.te-keluar').forEach(el => el.classList.toggle('hidden', kind !== 'keluar'));
      if (kind === 'keluar') {
        const ts = this.selects.tp;
        if (item.penerima && !ts.options[item.penerima]) ts.addOption({ value: item.penerima, text: item.penerima });
        ts.setValue(item.penerima || '', true);
        $('#tePj').value = item.pj || getPj();
      }
      bootstrap.Modal.getOrCreateInstance($('#mdlTrx')).show();
    },

    async saveTrxEdit(ev) {
      ev.preventDefault();
      const { kind, item } = this.trxEdit || {};
      if (!item) return;
      const p = { row: item.row, kode: item.kode, tanggal: $('#teTgl').value, jumlah: $('#teJumlah').value, gudang: $('#teGudang').value };
      if (kind === 'keluar') { p.penerima = this.selects.tp.getValue(); p.pj = $('#tePj').value.trim(); }
      const btn = $('#teBtn');
      busy(btn, true, 'Menyimpan...');
      try {
        const r = await adm(kind === 'masuk' ? 'masukUpdate' : 'keluarUpdate', p);
        bootstrap.Modal.getInstance($('#mdlTrx')).hide();
        toast(r.message, 'ok');
        (kind === 'masuk' ? Admin.Masuk : Admin.Keluar).load();
        this.refreshLookup();
      } catch (e) { alertErr(e); }
      finally { busy(btn, false); }
    }
  };

  /* =============== DASHBOARD =============== */
  Admin.Dashboard = {
    data: null, mode: 'bulanan', chTrx: null, chGudang: null,
    enter() { this.load(); },
    openPermintaan() {
      const p = (this.data && this.data.permintaan) || Admin.notif || {};
      Admin.Permintaan.st.tab = (!p.menunggu && p.ditangguhkan) ? 'Ditangguhkan' : 'Menunggu';
      Admin.go('permintaan');
    },
    async load() {
      try {
        const d = await adm('dashboard');
        this.data = d;
        $('#dHello').textContent = d.sapaan + ', ' + (getPj() || 'pengelola');
        $('#dDate').textContent = 'Ringkasan persediaan per ' + fmtTgl(d.tanggal);
        $('#tbGreet').textContent = fmtTgl(d.tanggal);
        const pr = d.permintaan || {};
        const belum = (pr.menunggu || 0) + (pr.ditangguhkan || 0);
        $('#sReq').textContent = fmtNum(belum);
        $('#sReqSub').textContent = belum
          ? `${fmtNum(pr.menunggu || 0)} menunggu, ${fmtNum(pr.ditangguhkan || 0)} ditangguhkan${pr.siap ? ` (${fmtNum(pr.siap)} siap)` : ''}`
          : 'Semua permintaan selesai';
        $('#sProduk').textContent = fmtNum(d.totalProduk);
        $('#sLow').textContent = fmtNum(d.kosong + d.menipis);
        $('#sLowSub').textContent = `${fmtNum(d.kosong)} kosong, ${fmtNum(d.menipis)} menipis`;
        $('#sTrx').textContent = fmtNum(d.masukBulanIni + d.keluarBulanIni);
        $('#sTrxSub').textContent = `${fmtNum(d.masukBulanIni)} masuk, ${fmtNum(d.keluarBulanIni)} keluar`;
        $('#dRecent').innerHTML = d.terbaru.length ? d.terbaru.map(t => `
          <li><div><b class="fw-semibold">${esc(t.nama)}</b><span class="s">${fmtTgl(t.tanggal)}${t.info ? ', ' + esc(t.info) : ''}</span></div>
          <div class="text-end"><span class="pill pill-${t.tipe.toLowerCase()}">${t.tipe}</span><span class="s tnum">${fmtNum(t.jumlah)} ${esc(t.satuan)}</span></div></li>`).join('')
          : '<li class="muted">Belum ada transaksi.</li>';
        $('#dLow').innerHTML = d.rendah.length ? d.rendah.map(p => `
          <li><div><b class="fw-semibold">${esc(p.nama)}</b><span class="s">Minimal ${fmtNum(p.min)} ${esc(p.satuan)}</span></div>
          <span class="pill pill-menipis tnum">Sisa ${fmtNum(p.stok)}</span></li>`).join('')
          : '<li class="muted">Semua stok di atas batas minimal.</li>';
        const ab = $('#dAnnualBadge');
        if (ab && d.tahunIni) {
          const sumArr = (a) => (a || []).reduce((s, n) => s + Number(n || 0), 0);
          const curYearTotal = sumArr(d.tahunIni.masuk) + sumArr(d.tahunIni.keluar);
          let yoy = '';
          if (d.perTahun && d.perTahun.labels && d.perTahun.labels.length >= 2) {
            const len = d.perTahun.labels.length;
            const prev = Number(d.perTahun.masuk[len - 2] || 0) + Number(d.perTahun.keluar[len - 2] || 0);
            const curr = Number(d.perTahun.masuk[len - 1] || 0) + Number(d.perTahun.keluar[len - 1] || 0);
            if (prev > 0) {
              const pct = Math.round(((curr - prev) / prev) * 100);
              yoy = ` (${pct >= 0 ? '+' : ''}${pct}% YoY)`;
            }
          }
          const yr = (d.tanggal || '').slice(0, 4) || new Date().getFullYear();
          ab.textContent = `Tahunan ${yr}: ${fmtNum(curYearTotal)} trx${yoy}`;
          ab.classList.remove('hidden');
        }
        this.drawTrx();
        this.drawGudang();
      } catch (e) { alertErr(e, 'Dashboard gagal dimuat'); }
    },
    drawTrx() {
      const d = this.data; if (!d) return;
      const src = d[this.mode] || d.bulanan;
      if (this.chTrx) this.chTrx.destroy();
      this.chTrx = new Chart($('#chTrx'), {
        type: 'bar',
        data: {
          labels: src.labels,
          datasets: [
            { label: 'Masuk', data: src.masuk, backgroundColor: '#0F5D4A', borderRadius: 6, maxBarThickness: 26 },
            { label: 'Keluar', data: src.keluar, backgroundColor: '#E9A23B', borderRadius: 6, maxBarThickness: 26 }
          ]
        },
        options: {
          responsive: true, maintainAspectRatio: false,
          plugins: {
            legend: { position: 'bottom', labels: { usePointStyle: true, boxWidth: 8, font: { family: 'Plus Jakarta Sans' } } },
            tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${c.parsed.y} transaksi` } }
          },
          scales: {
            y: { beginAtZero: true, ticks: { precision: 0, font: { family: 'Plus Jakarta Sans' } }, grid: { color: '#E9EFEC' }, border: { display: false } },
            x: { grid: { display: false }, ticks: { font: { family: 'Plus Jakarta Sans' } } }
          }
        }
      });
    },
    drawGudang() {
      const d = this.data;
      if (this.chGudang) this.chGudang.destroy();
      const colors = ['#0F5D4A', '#14745C', '#E9A23B', '#3D5A80'];
      this.chGudang = new Chart($('#chGudang'), {
        type: 'bar',
        data: {
          labels: d.gudang.labels,
          datasets: [{
            label: 'Sisa unit',
            data: d.gudang.data,
            backgroundColor: d.gudang.labels.map((_, i) => colors[i % colors.length]),
            borderRadius: 8,
            borderSkipped: false,
            maxBarThickness: 26
          }]
        },
        options: {
          indexAxis: 'y',
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            tooltip: { callbacks: { label: (c) => `Sisa: ${fmtNum(c.parsed.x)} unit` } }
          },
          scales: {
            x: {
              beginAtZero: true,
              ticks: { precision: 0, font: { family: 'Plus Jakarta Sans' } },
              grid: { color: '#E9EFEC' },
              border: { display: false }
            },
            y: {
              grid: { display: false },
              border: { display: false },
              ticks: { font: { family: 'Plus Jakarta Sans', weight: '600' }, color: '#15231E' }
            }
          }
        }
      });
    }
  };

  /* =============== DAFTAR BARANG =============== */
  Admin.Produk = {
    st: { page: 1, search: '', status: '' }, items: [], editing: null,
    enter(opts) {
      if (opts.status !== undefined) { this.st.status = opts.status; $('#pStatus').value = opts.status; }
      this.load();
    },
    async load(page) {
      if (page) this.st.page = page;
      $('#pBody').innerHTML = loadingRow(8);
      try {
        const r = await adm('produkList', { page: this.st.page, pageSize: 15, search: this.st.search, status: this.st.status });
        this.items = r.items;
        this.st.page = r.page;
        $('#pBody').innerHTML = r.items.length ? r.items.map((p, i) => `
          <tr>
            <td class="kode">${esc(p.kode)}</td>
            <td class="nm">${esc(p.nama)}</td>
            <td class="small muted">${esc(p.jenis)}</td>
            <td>${esc(p.satuan)}</td>
            <td class="num">${fmtNum(p.min)}</td>
            <td class="num fw-bold">${fmtNum(p.stok)}</td>
            <td>${pillStatus(p.status)}</td>
            <td class="act">
              <button class="btn btn-ghost btn-sm" onclick="Admin.Produk.openForm(${i})" aria-label="Edit"><span class="ms">edit</span></button>
              <button class="btn btn-danger-soft btn-sm" onclick="Admin.Produk.remove(${i})" aria-label="Hapus"><span class="ms">delete</span></button>
            </td>
          </tr>`).join('') : emptyRow(8, 'Tidak ada barang yang cocok', 'Ubah kata kunci atau filter status.');
        renderFoot($('#pFoot'), r, (p) => this.load(p));
      } catch (e) {
        $('#pBody').innerHTML = emptyRow(8, 'Daftar barang gagal dimuat', errMsg(e));
      }
    },
    openForm(i) {
      const p = i === undefined ? null : this.items[i];
      this.editing = p;
      $('#pfTitle').textContent = p ? 'Edit barang' : 'Tambah barang';
      $('#pfBtn').textContent = p ? 'Simpan perubahan' : 'Simpan barang';
      $('#pfKode').value = p ? p.kode : '';
      $('#pfKode').readOnly = !!p;
      $('#pfNama').value = p ? p.nama : '';
      $('#pfJenis').value = p ? p.jenis : '';
      $('#pfSatuan').value = p ? p.satuan : '';
      $('#pfMin').value = p ? p.min : '';
      bootstrap.Modal.getOrCreateInstance($('#mdlProduk')).show();
      setTimeout(() => (p ? $('#pfNama') : $('#pfKode')).focus(), 350);
    },
    async autoJenis() {
      if (this.editing) return;
      const kode = $('#pfKode').value.trim();
      if (kode.replace(/\D/g, '').length < 10) return;
      try { const j = await adm('jenisByKode', { kode }); if (j) $('#pfJenis').value = j; } catch (e) { }
    },
    async save(ev) {
      ev.preventDefault();
      const p = { kode: $('#pfKode').value.trim(), nama: $('#pfNama').value.trim(), jenis: $('#pfJenis').value.trim(), satuan: $('#pfSatuan').value.trim(), min: $('#pfMin').value };
      if (!p.kode || !p.nama || !p.satuan || p.min === '') { toast('Lengkapi kode, nama, satuan, dan stok minimal.', 'err'); return; }
      const btn = $('#pfBtn');
      busy(btn, true, 'Menyimpan...');
      try {
        const r = await adm(this.editing ? 'produkUpdate' : 'produkAdd', p);
        bootstrap.Modal.getInstance($('#mdlProduk')).hide();
        toast(r.message, 'ok');
        this.load();
        Admin.refreshLookup();
      } catch (e) { alertErr(e); }
      finally { busy(btn, false); }
    },
    async remove(i) {
      const p = this.items[i];
      const ok = await confirmDlg({
        title: 'Hapus barang ini?',
        html: `<b>${esc(p.nama)}</b><br><span class="small">${esc(p.kode)}</span>` +
          (p.stok > 0 ? `<div class="alert-x warn mt-3 text-start"><span class="ms">warning</span><div>Stok barang ini masih ${fmtNum(p.stok)} ${esc(p.satuan)}.</div></div>` : '') +
          `<p class="small muted mt-2 mb-0">Riwayat transaksinya tetap tersimpan, tetapi barang tidak bisa dipilih lagi.</p>`,
        confirmButtonText: 'Hapus barang'
      });
      if (!ok) return;
      try { const r = await adm('produkDelete', { kode: p.kode }); toast(r.message, 'ok'); this.load(); Admin.refreshLookup(); }
      catch (e) { alertErr(e); }
    }
  };

  /* =============== BARANG MASUK =============== */
  Admin.Masuk = {
    st: { page: 1, search: '', gudang: '' }, items: [],
    async enter() { await Admin.refsReady; this.load(); },
    info() {
      const p = Admin.lookupMap[Admin.selects.m.getValue()];
      const el = $('#mInfo');
      if (!p) { el.classList.add('hidden'); return; }
      el.className = 'info-line';
      el.innerHTML = `<span>Stok saat ini <b>${fmtNum(p.stok)} ${esc(p.satuan)}</b></span><span>${esc(p.jenis || '')}</span>`;
      $('#mJumlah').focus();
    },
    async save(ev) {
      ev.preventDefault();
      const p = { tanggal: $('#mTgl').value, kode: Admin.selects.m.getValue(), jumlah: $('#mJumlah').value, gudang: $('#mGudang').value };
      if (!p.tanggal || !p.kode || !p.jumlah || !p.gudang) { toast('Lengkapi tanggal, barang, jumlah, dan gudang.', 'err'); return; }
      const btn = $('#mBtn');
      busy(btn, true, 'Menyimpan...');
      try {
        const r = await adm('masukAdd', p);
        toast(r.message, 'ok');
        Admin.selects.m.clear(); $('#mJumlah').value = ''; $('#mInfo').classList.add('hidden');
        this.load(1);
        await Admin.refreshLookup();
        Admin.pollNotif(); // stok bertambah, permintaan ditangguhkan mungkin sudah bisa dipenuhi
        Admin.selects.m.focus();
      } catch (e) { alertErr(e); }
      finally { busy(btn, false); }
    },
    async load(page) {
      if (page) this.st.page = page;
      $('#mBody').innerHTML = loadingRow(7);
      try {
        const r = await adm('masukList', { page: this.st.page, pageSize: 15, search: this.st.search, gudang: this.st.gudang });
        this.items = r.items; this.st.page = r.page;
        $('#mBody').innerHTML = r.items.length ? r.items.map((x, i) => `
          <tr>
            <td class="tnum">${fmtTgl(x.tanggal)}</td>
            <td class="kode">${esc(x.kode)}</td>
            <td class="nm">${esc(x.nama)}</td>
            <td class="num fw-bold">${fmtNum(x.jumlah)}</td>
            <td>${esc(x.satuan)}</td>
            <td>${esc(x.gudang)}</td>
            <td class="act">
              <button class="btn btn-ghost btn-sm" onclick="Admin.openTrxEdit('masuk', Admin.Masuk.items[${i}])" aria-label="Edit"><span class="ms">edit</span></button>
              <button class="btn btn-danger-soft btn-sm" onclick="Admin.Masuk.remove(${i})" aria-label="Hapus"><span class="ms">delete</span></button>
            </td>
          </tr>`).join('') : emptyRow(7, 'Belum ada data barang masuk yang cocok');
        renderFoot($('#mFoot'), r, (p) => this.load(p));
      } catch (e) { $('#mBody').innerHTML = emptyRow(7, 'Data gagal dimuat', errMsg(e)); }
    },
    async remove(i) {
      const x = this.items[i];
      const ok = await confirmDlg({
        title: 'Hapus data barang masuk?',
        html: `${esc(x.nama)}, ${fmtNum(x.jumlah)} ${esc(x.satuan)} (${fmtTgl(x.tanggal)}).<br>Stok barang akan dikurangi ${fmtNum(x.jumlah)}.`,
        confirmButtonText: 'Hapus'
      });
      if (!ok) return;
      try { const r = await adm('masukDelete', { row: x.row, kode: x.kode }); toast(r.message, 'ok'); this.load(); Admin.refreshLookup(); }
      catch (e) { alertErr(e); }
    }
  };

  /* =============== BARANG KELUAR =============== */
  Admin.Keluar = {
    st: { page: 1, search: '', gudang: '' }, items: [],
    async enter() { await Admin.refsReady; this.load(); },
    async onBarang() {
      const kode = Admin.selects.k.getValue();
      this.info();
      if (!kode) { fillSelect($('#kGudang'), Admin.gudang, 'Pilih gudang'); return; }
      try {
        const list = await adm('gudangByProduk', { kode });
        fillSelect($('#kGudang'), list, list.length > 1 ? 'Pilih gudang' : undefined);
      } catch (e) { }
      $('#kJumlah').focus();
    },
    info() {
      const p = Admin.lookupMap[Admin.selects.k.getValue()];
      const el = $('#kInfo');
      if (!p) { el.classList.add('hidden'); return; }
      const q = Number($('#kJumlah').value || 0);
      const kurang = q > p.stok;
      el.className = 'info-line' + (kurang ? ' warn' : '');
      el.innerHTML = kurang
        ? `<span><span class="ms">warning</span> Stok tidak cukup. Tersedia <b>${fmtNum(p.stok)} ${esc(p.satuan)}</b>.</span>`
        : `<span>Stok tersedia <b>${fmtNum(p.stok)} ${esc(p.satuan)}</b></span>`;
    },
    async save(ev) {
      ev.preventDefault();
      const p = {
        tanggal: $('#kTgl').value, kode: Admin.selects.k.getValue(), jumlah: $('#kJumlah').value, gudang: $('#kGudang').value,
        penerima: Admin.selects.kp.getValue(), pj: $('#kPj').value.trim()
      };
      if (!p.tanggal || !p.kode || !p.jumlah || !p.gudang || !p.penerima || !p.pj) { toast('Lengkapi semua isian barang keluar.', 'err'); return; }
      const btn = $('#kBtn');
      busy(btn, true, 'Menyimpan...');
      try {
        const r = await adm('keluarAdd', p);
        setPj(p.pj);
        toast(r.message, 'ok');
        Admin.selects.k.clear(); Admin.selects.kp.clear(); $('#kJumlah').value = ''; $('#kInfo').classList.add('hidden');
        this.load(1);
        Admin.refreshLookup();
      } catch (e) { alertErr(e); }
      finally { busy(btn, false); }
    },
    async load(page) {
      if (page) this.st.page = page;
      $('#kBody').innerHTML = loadingRow(7);
      try {
        const r = await adm('keluarList', { page: this.st.page, pageSize: 15, search: this.st.search, gudang: this.st.gudang });
        this.items = r.items; this.st.page = r.page;
        $('#kBody').innerHTML = r.items.length ? r.items.map((x, i) => `
          <tr>
            <td class="tnum">${fmtTgl(x.tanggal)}</td>
            <td><div class="nm">${esc(x.nama)}</div><div class="kode">${esc(x.kode)}</div></td>
            <td class="num"><b>${fmtNum(x.jumlah)}</b> <span class="small muted">${esc(x.satuan)}</span></td>
            <td>${esc(x.gudang)}</td>
            <td>${esc(x.penerima)}</td>
            <td>${esc(x.pj)}</td>
            <td class="act">
              <button class="btn btn-ghost btn-sm" onclick="Admin.openTrxEdit('keluar', Admin.Keluar.items[${i}])" aria-label="Edit"><span class="ms">edit</span></button>
              <button class="btn btn-danger-soft btn-sm" onclick="Admin.Keluar.remove(${i})" aria-label="Hapus"><span class="ms">delete</span></button>
            </td>
          </tr>`).join('') : emptyRow(7, 'Belum ada data barang keluar yang cocok');
        renderFoot($('#kFoot'), r, (p) => this.load(p));
      } catch (e) { $('#kBody').innerHTML = emptyRow(7, 'Data gagal dimuat', errMsg(e)); }
    },
    async remove(i) {
      const x = this.items[i];
      const ok = await confirmDlg({
        title: 'Hapus data barang keluar?',
        html: `${esc(x.nama)}, ${fmtNum(x.jumlah)} ${esc(x.satuan)} untuk ${esc(x.penerima)}.<br>Stok akan dikembalikan sebanyak ${fmtNum(x.jumlah)}.`,
        confirmButtonText: 'Hapus'
      });
      if (!ok) return;
      try { const r = await adm('keluarDelete', { row: x.row, kode: x.kode }); toast(r.message, 'ok'); this.load(); Admin.refreshLookup(); }
      catch (e) { alertErr(e); }
    }
  };

  /* =============== PERMINTAAN =============== */
  Admin.Permintaan = {
    st: { tab: 'Menunggu', search: '', page: 1, perPage: 8 },
    items: [], counts: {}, viewedBefore: 0, action: null,

    enter() {
      this.viewedBefore = Number(store.get('simpel_viewed') || 0);
      this.load();
    },

    async load(keep) {
      if (!keep) $('#reqList').innerHTML = `<div class="empty"><span class="spin"></span><p class="mt-2">Memuat permintaan...</p></div>`;
      try {
        const r = await adm('permintaanList');
        this.items = r.items;
        this.counts = r.counts;
        this.render();
        store.set('simpel_viewed', String(Date.now()));
      } catch (e) {
        $('#reqList').innerHTML = `<div class="empty"><span class="ms">cloud_off</span><b>Permintaan gagal dimuat</b>${esc(errMsg(e))}</div>`;
      }
    },

    render() {
      const st = this.st, c = this.counts;
      const tabs = [
        ['Menunggu', c.Menunggu || 0, (c.Menunggu || 0) > 0],
        ['Ditangguhkan', c.Ditangguhkan || 0, (c.siap || 0) > 0],
        ['Disetujui', c.Disetujui || 0, false],
        ['Dibatalkan', c.Dibatalkan || 0, false],
        ['Semua', this.items.length, false]
      ];
      $('#reqTabs').innerHTML = tabs.map(([k, n, hot]) =>
        `<button class="tab-x ${st.tab === k ? 'active' : ''}" data-tab="${k}">${k}<span class="cnt ${hot ? 'hot' : ''}">${fmtNum(n)}</span>${k === 'Ditangguhkan' && c.siap ? `<span class="pill pill-siap">${c.siap} siap</span>` : ''}</button>`).join('');
      $$('#reqTabs .tab-x').forEach(b => b.onclick = () => { st.tab = b.dataset.tab; st.page = 1; this.render(); });

      const q = st.search;
      const groups = {}, order = [];
      this.items.forEach(x => {
        if (st.tab !== 'Semua' && x.status !== st.tab) return;
        if (q && !(x.no.toLowerCase().includes(q) || x.nama.toLowerCase().includes(q) || x.barang.toLowerCase().includes(q))) return;
        if (!groups[x.no]) { groups[x.no] = []; order.push(x.no); }
        groups[x.no].push(x);
      });
      if (st.tab === 'Ditangguhkan') order.sort((a, b) => (groups[b].some(i => i.siap) ? 1 : 0) - (groups[a].some(i => i.siap) ? 1 : 0));
      if (st.tab === 'Menunggu') order.reverse(); // yang paling lama menunggu diproses dulu

      if (!order.length) {
        const kosong = {
          Menunggu: ['task_alt', 'Semua permintaan sudah diproses', 'Permintaan baru akan muncul di sini dan ditandai titik merah di menu.'],
          Ditangguhkan: ['pause_circle', 'Tidak ada permintaan yang ditangguhkan', ''],
          Disetujui: ['inbox', 'Belum ada permintaan yang disetujui', ''],
          Dibatalkan: ['cancel', 'Tidak ada permintaan yang dibatalkan', ''],
          Semua: ['inbox', 'Belum ada permintaan', '']
        }[st.tab];
        $('#reqList').innerHTML = q ? `<div class="empty"><span class="ms">search_off</span><b>Tidak ada yang cocok dengan pencarian</b></div>`
          : `<div class="empty"><span class="ms">${kosong[0]}</span><b>${kosong[1]}</b>${kosong[2]}</div>`;
        $('#reqPager').innerHTML = '';
        return;
      }
      const pages = Math.ceil(order.length / st.perPage);
      st.page = Math.min(st.page, pages);
      const slice = order.slice((st.page - 1) * st.perPage, st.page * st.perPage);

      $('#reqList').innerHTML = slice.map(no => {
        const items = groups[no], g = items[0];
        const isNew = g.ts > this.viewedBefore && g.status === 'Menunggu';
        const open = items.filter(i => i.status !== 'Disetujui' && i.status !== 'Dibatalkan');
        const approved = this.items.filter(i => i.no === no && i.status === 'Disetujui');
        return `
        <article class="req-card admin-req ${isNew ? 'is-new' : ''}">
          <div class="req-head">
            <div>
              <span class="req-no">${esc(no)}</span>${isNew ? '<span class="new-tag">Baru</span>' : ''}<br>
              <b>${esc(g.nama)}</b> <span class="meta">${fmtTgl(g.waktu)}, ${relTime(g.ts)}</span>
              <div class="kep">${esc(g.keperluan)}</div>
              ${g.catatan ? `<div class="kep muted">Catatan: ${esc(g.catatan)}</div>` : ''}
            </div>
            <div class="d-flex gap-2 flex-wrap align-items-start">
              ${open.length > 1 ? `<button class="btn btn-soft btn-sm" onclick="Admin.Permintaan.openApprove({no:'${esc(no)}'})"><span class="ms">done_all</span> Setujui ${open.length} barang</button>` : ''}
              ${approved.length ? `<button class="btn btn-ghost btn-sm" onclick="Admin.Permintaan.printBon('${esc(no)}')"><span class="ms">print</span> Cetak bon</button>` : ''}
            </div>
          </div>
          <div class="req-items">
            ${items.map(i => this.itemHtml(i)).join('')}
          </div>
        </article>`;
      }).join('');

      $('#reqPager').innerHTML = pages > 1 ? `
        <button class="btn btn-ghost btn-sm" ${st.page <= 1 ? 'disabled' : ''} data-p="-1"><span class="ms">chevron_left</span></button>
        <span class="align-self-center small muted">Halaman ${st.page} dari ${pages}</span>
        <button class="btn btn-ghost btn-sm" ${st.page >= pages ? 'disabled' : ''} data-p="1"><span class="ms">chevron_right</span></button>` : '';
      $$('#reqPager [data-p]').forEach(b => b.onclick = () => { st.page += Number(b.dataset.p); this.render(); window.scrollTo(0, 0); });
    },

    itemHtml(i) {
      const id = esc(i.id);
      let acts = '';
      if (i.status !== 'Disetujui' && i.status !== 'Dibatalkan') {
        acts = `
          <button class="btn ${i.status === 'Menunggu' || i.siap ? 'btn-primary' : 'btn-ghost'} btn-sm" onclick="Admin.Permintaan.openApprove({id:'${id}'})"><span class="ms">check</span> Setujui</button>
          <button class="btn btn-ghost btn-sm" onclick="Admin.Permintaan.openEdit('${id}')" aria-label="Edit barang atau jumlah" title="Edit barang / jumlah"><span class="ms">edit</span></button>
          ${i.status === 'Menunggu' ? `<button class="btn btn-amber btn-sm" onclick="Admin.Permintaan.openTangguh('${id}')"><span class="ms">pause</span> Tangguhkan</button>` :
            `<button class="btn btn-ghost btn-sm" onclick="Admin.Permintaan.openTangguh('${id}')" aria-label="Ubah alasan" title="Ubah alasan"><span class="ms">edit_note</span></button>`}
          <button class="btn btn-ghost btn-sm" onclick="Admin.Permintaan.openBatal('${id}')" aria-label="Batalkan permintaan" title="Batalkan"><span class="ms">cancel</span></button>
          <button class="btn btn-danger-soft btn-sm" onclick="Admin.Permintaan.remove('${id}')" aria-label="Hapus" title="Hapus"><span class="ms">delete</span></button>`;
      } else if (i.status === 'Dibatalkan') {
        acts = `<button class="btn btn-danger-soft btn-sm" onclick="Admin.Permintaan.remove('${id}')" aria-label="Hapus" title="Hapus"><span class="ms">delete</span></button>`;
      }
      let ket = '';
      if (i.status === 'Disetujui') ket = `Disetujui oleh ${esc(i.oleh)} dari ${esc(i.gudang)}, ${fmtTgl(i.waktuProses)}`;
      else if (i.status === 'Dibatalkan') ket = `${esc(i.ket || 'Dibatalkan.')}${i.oleh ? ` <span class="muted">(${esc(i.oleh)}, ${fmtTgl(i.waktuProses)})</span>` : ''}`;
      else if (i.ket) ket = esc(i.ket) + (i.oleh ? ` <span class="muted">(${esc(i.oleh)})</span>` : '');
      return `
        <div class="ai-row">
          <div><div class="nm">${esc(i.barang)}</div><div class="kd">${esc(i.kode)}</div></div>
          <div class="tnum"><b>${fmtNum(i.jumlah)}</b> ${esc(i.satuan)}</div>
          <div>
            ${(i.status === 'Disetujui' || i.status === 'Dibatalkan') ? pillStatus(i.status) : `<div class="stk ${i.cukup ? '' : 'kurang'}">Stok ${fmtNum(i.stok)}${i.adaProduk ? '' : ' (barang terhapus)'}</div>`}
            ${i.status === 'Ditangguhkan' ? (i.siap ? '<span class="pill pill-siap mt-1"><span class="ms">inventory</span>Stok sudah tersedia</span>' : pillStatus(i.status)) : ''}
          </div>
          <div class="acts">${acts}</div>
          ${ket ? `<div class="ket">${ket}</div>` : ''}
        </div>`;
    },

    async openApprove(target) {
      this.action = target;
      const pjVal = getPj();
      $('#apPj').value = pjVal;
      let items;
      if (target.id) items = this.items.filter(x => x.id === target.id);
      else items = this.items.filter(x => x.no === target.no && x.status !== 'Disetujui' && x.status !== 'Dibatalkan');
      if (!items.length) return;
      const hasShort = items.some(i => !i.cukup);
      $('#apInfo').innerHTML = `<div class="small muted mb-2">${esc(items[0].no)}, ${esc(items[0].nama)}</div>` +
        `<div class="ap-list">${items.map(i => {
          const defQty = (!i.cukup && i.stok > 0) ? i.stok : i.jumlah;
          return `<div class="ap-item">
            <div class="ap-item-info">
              <b>${esc(i.barang)}</b>
              <span class="small ${i.cukup ? 'muted' : 'text-danger fw-semibold'}">Diminta ${fmtNum(i.jumlah)} ${esc(i.satuan)} · Stok ${fmtNum(i.stok)}</span>
            </div>
            <div class="ap-item-qty">
              <input type="number" class="form-control form-control-sm tnum ap-qty" data-id="${esc(i.id)}" min="1" max="9999" value="${defQty}" aria-label="Jumlah disetujui untuk ${esc(i.barang)}">
              <span class="small muted">${esc(i.satuan)}</span>
            </div>
          </div>`;
        }).join('')}</div>` +
        (hasShort ? `<div class="alert-x warn mt-2 mb-0"><span class="ms">info</span><div>Stok kurang dari permintaan. Jumlah disetujui bisa disesuaikan sebelum menyetujui.</div></div>` : '');
      fillSelect($('#apGudang'), Admin.gudang.length ? Admin.gudang : ['Gudang 1']);
      bootstrap.Modal.getOrCreateInstance($('#mdlApprove')).show();
      if (target.id) {
        try {
          const list = await adm('gudangByProduk', { kode: items[0].kode });
          fillSelect($('#apGudang'), list);
        } catch (e) { }
      }
    },

    async confirmApprove(ev) {
      ev.preventDefault();
      const gudang = $('#apGudang').value, pj = $('#apPj').value.trim();
      if (!pj) { toast('Isi nama penanggung jawab.', 'err'); return; }
      const qtyMap = {};
      for (const inp of $$('.ap-qty', $('#apInfo'))) {
        const q = parseInt(inp.value, 10);
        if (!q || q < 1) { toast('Jumlah disetujui minimal 1.', 'err'); inp.focus(); return; }
        qtyMap[inp.dataset.id] = q;
      }
      const btn = $('#apBtn');
      busy(btn, true, 'Memproses...');
      const t = this.action;
      try {
        if (t.id) {
          const r = await adm('permintaanApprove', { id: t.id, gudang, pj, jumlah: qtyMap[t.id] });
          bootstrap.Modal.getInstance($('#mdlApprove')).hide();
          setPj(pj);
          if (r.success) toast(r.message, 'ok');
          else if (r.code === 'STOK_KURANG') {
            const go = await Swal.fire({
              icon: 'warning', title: 'Stok tidak cukup', text: r.message + ' Tangguhkan permintaan ini?',
              showCancelButton: true, confirmButtonText: 'Tangguhkan', cancelButtonText: 'Nanti saja', reverseButtons: true
            });
            if (go.isConfirmed) this.openTangguh(t.id, `Stok belum mencukupi (sisa ${r.stok}).`);
          } else Swal.fire({ icon: 'info', title: 'Tidak diproses', text: r.message });
        } else {
          const r = await adm('permintaanApproveGroup', { no: t.no, gudang, pj, qtyMap });
          bootstrap.Modal.getInstance($('#mdlApprove')).hide();
          setPj(pj);
          if (r.disetujui) toast(`${r.disetujui} barang disetujui.`, 'ok');
          if (r.gagal.length) {
            Swal.fire({
              icon: 'info', title: `${r.gagal.length} barang belum bisa disetujui`,
              html: `<ul class="text-start small">${r.gagal.map(m => `<li>${esc(m)}</li>`).join('')}</ul><p class="small mb-0">Tangguhkan barang tersebut supaya pemohon tahu alasannya.</p>`
            });
          }
        }
        this.afterChange();
      } catch (e) { alertErr(e); }
      finally { busy(btn, false); }
    },

    openTangguh(id, alasan) {
      const i = this.items.find(x => x.id === id);
      if (!i) return;
      this.action = { id };
      $('#tgInfo').innerHTML = `<b>${esc(i.barang)}</b>, ${fmtNum(i.jumlah)} ${esc(i.satuan)}<br><span class="small muted">${esc(i.nama)}. Stok saat ini ${fmtNum(i.stok)}.</span>`;
      $('#tgAlasan').value = alasan || (i.status === 'Ditangguhkan' ? i.ket : (i.cukup ? '' : `Stok belum mencukupi (sisa ${i.stok}).`));
      $('#tgPj').value = getPj();
      bootstrap.Modal.getOrCreateInstance($('#mdlTangguh')).show();
    },

    async confirmTangguh(ev) {
      ev.preventDefault();
      const alasan = $('#tgAlasan').value.trim(), pj = $('#tgPj').value.trim();
      if (!alasan) { toast('Tulis alasan penangguhan supaya pemohon tahu.', 'err'); $('#tgAlasan').focus(); return; }
      if (!pj) { toast('Isi nama pengelola.', 'err'); return; }
      const btn = $('#tgBtn');
      busy(btn, true, 'Menyimpan...');
      try {
        const r = await adm('permintaanTangguh', { id: this.action.id, alasan, pj });
        setPj(pj);
        bootstrap.Modal.getInstance($('#mdlTangguh')).hide();
        toast(r.message, 'ok');
        this.afterChange();
      } catch (e) { alertErr(e); }
      finally { busy(btn, false); }
    },

    async remove(id) {
      const i = this.items.find(x => x.id === id);
      if (!i) return;
      const ok = await confirmDlg({
        title: 'Hapus permintaan ini?',
        html: `<b>${esc(i.barang)}</b>, ${fmtNum(i.jumlah)} ${esc(i.satuan)} dari ${esc(i.nama)}.<br><span class="small muted">Pakai hapus hanya untuk permintaan yang salah input atau dobel.</span>`,
        confirmButtonText: 'Hapus permintaan'
      });
      if (!ok) return;
      try { const r = await adm('permintaanDelete', { id }); toast(r.message, 'ok'); this.afterChange(); }
      catch (e) { alertErr(e); }
    },

    afterChange() {
      this.load(true);
      Admin.pollNotif();
      Admin.refreshLookup();
    },

    manualRows: [],
    manualNamaTs: null,
    manualSeq: 0,

    nowLocalInput() {
      const d = new Date();
      const pad = n => String(n).padStart(2, '0');
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    },

    async openManual() {
      await Admin.refsReady;
      if (!this.manualNamaTs) {
        this.manualNamaTs = new TomSelect('#mrNama', {
          options: Admin.pegawai.map(n => ({ value: n, text: n })),
          maxItems: 1, maxOptions: 80, create: false, persist: false,
          placeholder: 'Ketik untuk mencari nama pegawai',
          dropdownParent: 'body'
        });
      } else {
        this.manualNamaTs.clear(true);
        this.manualNamaTs.clearOptions();
        this.manualNamaTs.addOptions(Admin.pegawai.map(n => ({ value: n, text: n })));
      }
      $('#mrWaktu').value = this.nowLocalInput();
      $('#mrKeperluan').value = '';
      $('#mrCatatan').value = '';
      this.manualRows.forEach(r => { try { r.ts.destroy(); } catch (e) { } });
      this.manualRows = [];
      $('#mrItems').innerHTML = '';
      this.addManualItem();
      this.syncManualNote();
      bootstrap.Modal.getOrCreateInstance($('#mdlManualReq')).show();
    },

    addManualItem() {
      if (this.manualRows.length >= 15) { toast('Maksimal 15 barang dalam satu permintaan.', 'err'); return; }
      const id = ++this.manualSeq;
      const row = document.createElement('div');
      row.className = 'mr-row';
      row.dataset.id = id;
      row.innerHTML = `
        <div class="mr-prod"><select id="mrProd_${id}" placeholder="Cari nama atau kode barang"></select></div>
        <div class="mr-qty"><input type="number" id="mrQty_${id}" class="form-control tnum" min="1" max="9999" value="1" aria-label="Jumlah"></div>
        <button type="button" class="btn btn-danger-soft btn-icon mr-del" onclick="Admin.Permintaan.removeManualItem(${id})" aria-label="Hapus baris"><span class="ms">close</span></button>`;
      $('#mrItems').appendChild(row);
      const selEl = $(`#mrProd_${id}`);
      const ts = new TomSelect(selEl, {
        valueField: 'kode', labelField: 'nama', searchField: ['nama', 'kode', 'jenis'],
        options: Admin.lookup, maxItems: 1, maxOptions: 60, dropdownParent: 'body',
        placeholder: 'Cari nama atau kode barang',
        render: {
          option: (d, e) => `<div class="opt-produk"><div><b>${e(d.nama)}</b><small>${e(d.kode)} · ${e(d.jenis || '-')}</small></div><span class="opt-stok ${d.stok <= 0 ? 'nol' : ''}">Stok ${fmtNum(d.stok)} ${e(d.satuan)}</span></div>`,
          item: (d, e) => `<div>${e(d.nama)} <span class="muted small">(${fmtNum(d.stok)} ${e(d.satuan)})</span></div>`
        },
        onChange: () => this.syncManualNote()
      });
      $(`#mrQty_${id}`).addEventListener('input', () => this.syncManualNote());
      this.manualRows.push({ id, el: row, ts });
      this.syncManualDel();
    },

    removeManualItem(id) {
      if (this.manualRows.length <= 1) return;
      const idx = this.manualRows.findIndex(r => r.id === id);
      if (idx < 0) return;
      try { this.manualRows[idx].ts.destroy(); } catch (e) { }
      this.manualRows[idx].el.remove();
      this.manualRows.splice(idx, 1);
      this.syncManualDel();
      this.syncManualNote();
    },

    syncManualDel() {
      const single = this.manualRows.length <= 1;
      this.manualRows.forEach(r => {
        const btn = r.el.querySelector('.mr-del');
        if (btn) btn.disabled = single;
      });
    },

    syncManualNote() {
      const note = $('#mrStockNote');
      if (!note) return;
      const kurang = [];
      this.manualRows.forEach(r => {
        const kode = r.ts.getValue();
        if (!kode) return;
        const p = Admin.lookup.find(x => x.kode === kode);
        const j = Number($(`#mrQty_${r.id}`).value) || 0;
        if (p && j > p.stok) kurang.push(`${p.nama} (sisa ${fmtNum(p.stok)} ${p.satuan})`);
      });
      if (kurang.length) {
        note.innerHTML = `<span class="ms" style="font-size:16px">info</span> Stok kurang untuk ${esc(kurang.join(', '))}, akan otomatis tercatat sebagai <b>Ditangguhkan</b>.`;
        note.classList.remove('hidden');
      } else {
        note.classList.add('hidden');
        note.textContent = '';
      }
    },

    async saveManual(ev) {
      ev.preventDefault();
      const nama = this.manualNamaTs ? this.manualNamaTs.getValue() : '';
      const waktu = $('#mrWaktu').value;
      const keperluan = $('#mrKeperluan').value.trim();
      const catatan = $('#mrCatatan').value.trim();
      if (!nama) { toast('Pilih nama pemohon dari daftar pegawai.', 'err'); return; }
      if (!keperluan) { toast('Isi keperluan permintaan.', 'err'); $('#mrKeperluan').focus(); return; }
      const items = [];
      for (const r of this.manualRows) {
        const kode = r.ts.getValue();
        const jumlah = parseInt($(`#mrQty_${r.id}`).value, 10);
        if (!kode) { toast('Pilih barang pada semua baris atau hapus baris kosong.', 'err'); return; }
        if (!jumlah || jumlah < 1) { toast('Jumlah barang minimal 1.', 'err'); return; }
        items.push({ kode, jumlah });
      }
      const btn = $('#mrBtn');
      busy(btn, true, 'Menyimpan...');
      try {
        const res = await adm('permintaanAddManual', { nama, waktu, keperluan, catatan, items });
        bootstrap.Modal.getInstance($('#mdlManualReq')).hide();
        const nT = (res.items || []).filter(x => x.status === 'Ditangguhkan').length;
        const nM = (res.items || []).length - nT;
        toast(`Permintaan ${res.no} tersimpan (${nM ? nM + ' menunggu' : ''}${nM && nT ? ', ' : ''}${nT ? nT + ' ditangguhkan' : ''}).`, 'ok');
        this.st.tab = nM > 0 ? 'Menunggu' : 'Ditangguhkan';
        this.st.page = 1;
        this.afterChange();
      } catch (e) { alertErr(e); }
      finally { busy(btn, false); }
    },

    editId: null,
    editBarangTs: null,

    async openEdit(id) {
      await Admin.refsReady;
      const item = this.items.find(x => x.id === id);
      if (!item || item.status === 'Disetujui') return;
      this.editId = id;
      $('#erInfo').innerHTML = `<b>${esc(item.no)}</b> · ${esc(item.nama)}<br>Sebelumnya: <b>${esc(item.barang)}</b> (${fmtNum(item.jumlah)} ${esc(item.satuan)})`;
      if (!this.editBarangTs) {
        this.editBarangTs = new TomSelect('#erBarang', {
          valueField: 'kode', labelField: 'nama', searchField: ['nama', 'kode', 'jenis'],
          options: Admin.lookup, maxItems: 1, maxOptions: 60, dropdownParent: 'body',
          placeholder: 'Cari nama atau kode barang',
          render: {
            option: (d, e) => `<div class="opt-produk"><div><b>${e(d.nama)}</b><small>${e(d.kode)} · ${e(d.jenis || '-')}</small></div><span class="opt-stok ${d.stok <= 0 ? 'nol' : ''}">Stok ${fmtNum(d.stok)} ${e(d.satuan)}</span></div>`,
            item: (d, e) => `<div>${e(d.nama)} <span class="muted small">(${fmtNum(d.stok)} ${e(d.satuan)})</span></div>`
          },
          onChange: () => this.syncEditNote()
        });
        $('#erJumlah').addEventListener('input', () => this.syncEditNote());
      } else {
        this.editBarangTs.clearOptions();
        this.editBarangTs.addOptions(Admin.lookup);
      }
      this.editBarangTs.setValue(item.kode, true);
      $('#erJumlah').value = item.jumlah;
      this.syncEditNote();
      bootstrap.Modal.getOrCreateInstance($('#mdlEditReq')).show();
    },

    syncEditNote() {
      const kode = this.editBarangTs ? this.editBarangTs.getValue() : '';
      const prod = Admin.lookup.find(x => x.kode === kode);
      const qty = Number($('#erJumlah').value) || 0;
      $('#erSatuan').textContent = prod ? prod.satuan : '-';
      const note = $('#erNote');
      if (!prod) {
        note.innerHTML = '<span class="muted">Pilih barang dari daftar untuk melihat stok saat ini.</span>';
        return;
      }
      if (qty > prod.stok) {
        note.innerHTML = `<span style="color:var(--amber-ink)">Stok tersedia ${fmtNum(prod.stok)} ${esc(prod.satuan)} (kurang dari ${fmtNum(qty)}). Status akan menjadi <b>Ditangguhkan</b>.</span>`;
      } else {
        note.innerHTML = `<span style="color:var(--g700)">Stok tersedia ${fmtNum(prod.stok)} ${esc(prod.satuan)}. Siap disetujui.</span>`;
      }
    },

    async saveEdit(ev) {
      ev.preventDefault();
      const kode = this.editBarangTs ? this.editBarangTs.getValue() : '';
      const jumlah = parseInt($('#erJumlah').value, 10);
      if (!kode) { toast('Pilih barang terlebih dahulu.', 'err'); return; }
      if (!jumlah || jumlah < 1) { toast('Jumlah minimal 1.', 'err'); $('#erJumlah').focus(); return; }
      const btn = $('#erBtn');
      busy(btn, true, 'Menyimpan...');
      try {
        const res = await adm('permintaanUpdateItem', { id: this.editId, kode, jumlah });
        bootstrap.Modal.getInstance($('#mdlEditReq')).hide();
        toast(res.message, 'ok');
        this.afterChange();
      } catch (e) { alertErr(e); }
      finally { busy(btn, false); }
    },

    openBatal(id) {
      const i = this.items.find(x => x.id === id);
      if (!i || i.status === 'Disetujui' || i.status === 'Dibatalkan') return;
      this.action = { id };
      $('#btInfo').innerHTML = `<b>${esc(i.barang)}</b>, ${fmtNum(i.jumlah)} ${esc(i.satuan)}<br><span class="small muted">${esc(i.no)} · ${esc(i.nama)}</span>`;
      $('#btAlasan').value = '';
      $('#btPj').value = getPj();
      bootstrap.Modal.getOrCreateInstance($('#mdlBatal')).show();
    },

    async confirmBatal(ev) {
      ev.preventDefault();
      const alasan = $('#btAlasan').value.trim(), pj = $('#btPj').value.trim();
      if (!alasan) { toast('Tulis alasan pembatalan.', 'err'); $('#btAlasan').focus(); return; }
      if (!pj) { toast('Isi nama pengelola.', 'err'); return; }
      const btn = $('#btBtn');
      busy(btn, true, 'Membatalkan...');
      try {
        const r = await adm('permintaanBatal', { id: this.action.id, alasan, pj });
        setPj(pj);
        bootstrap.Modal.getInstance($('#mdlBatal')).hide();
        toast(r.message, 'ok');
        this.afterChange();
      } catch (e) { alertErr(e); }
      finally { busy(btn, false); }
    },

    printBon(no) {
      const items = this.items.filter(x => x.no === no && x.status === 'Disetujui');
      if (!items.length) { toast('Belum ada barang yang disetujui pada permintaan ini.', 'info'); return; }
      const g = items[0];
      const pengelola = g.oleh || getPj() || 'Pengelola Persediaan';
      const tglProses = g.waktuProses ? fmtTgl(g.waktuProses) : fmtTgl(today());
      const html = `
        <div class="bon-sheet">
          <div class="bon-head">
            <div>
              <div class="bon-inst">BALAI DIKLAT KEAGAMAAN BANDUNG</div>
              <div class="bon-title">BON PENGELUARAN / TANDA TERIMA BARANG</div>
              <div class="bon-sub">SIMPEL · Sistem Informasi Manajemen Persediaan dan Logistik</div>
            </div>
            <div class="bon-no-box">
              <span>Nomor Bon</span>
              <b class="tnum">${esc(no)}</b>
            </div>
          </div>
          <div class="bon-meta">
            <div><span>Nama Pemohon</span><b>${esc(g.nama)}</b></div>
            <div><span>Tanggal Pengajuan</span><b>${fmtTgl(g.waktu)}</b></div>
            <div><span>Keperluan</span><b>${esc(g.keperluan)}</b></div>
            <div><span>Tanggal Disetujui</span><b>${tglProses}</b></div>
          </div>
          <table class="bon-tbl">
            <thead>
              <tr>
                <th style="width:42px">No</th>
                <th style="width:120px">Kode</th>
                <th>Nama Barang</th>
                <th style="width:90px;text-align:right">Jumlah</th>
                <th style="width:95px">Satuan</th>
                <th style="width:110px">Gudang</th>
              </tr>
            </thead>
            <tbody>
              ${items.map((it, idx) => `
                <tr>
                  <td class="tnum">${idx + 1}</td>
                  <td class="tnum">${esc(it.kode)}</td>
                  <td>${esc(it.barang)}</td>
                  <td class="tnum" style="text-align:right;font-weight:700">${fmtNum(it.jumlah)}</td>
                  <td>${esc(it.satuan)}</td>
                  <td>${esc(it.gudang || '-')}</td>
                </tr>`).join('')}
            </tbody>
          </table>
          ${g.catatan ? `<div class="bon-note"><b>Catatan:</b> ${esc(g.catatan)}</div>` : ''}
          <div class="bon-sign">
            <div>
              <span>Yang Menerima / Pemohon,</span>
              <div class="bon-sign-space"></div>
              <b>${esc(g.nama)}</b>
            </div>
            <div>
              <span>Pengelola Persediaan,</span>
              <div class="bon-sign-space"></div>
              <b>${esc(pengelola)}</b>
            </div>
          </div>
        </div>`;
      $('#bonPreview').innerHTML = html;
      $('#bonPrintRoot').innerHTML = html;
      bootstrap.Modal.getOrCreateInstance($('#mdlPrintBon')).show();
    },

    doPrintBon() {
      document.body.classList.add('printing-bon');
      const cleanup = () => {
        document.body.classList.remove('printing-bon');
        window.removeEventListener('afterprint', cleanup);
      };
      window.addEventListener('afterprint', cleanup);
      setTimeout(() => {
        window.print();
        setTimeout(cleanup, 1200);
      }, 60);
    }
  };

  /* =============== STOK OPNAME =============== */
  Admin.Opname = {
    st: { page: 1, search: '', filter: '' }, items: [],
    async enter() { await Admin.refsReady; this.load(); },
    onBarang() {
      const p = Admin.lookupMap[Admin.selects.o.getValue()];
      $('#oBox').classList.toggle('hidden', !p);
      if (!p) return;
      $('#oSistem').textContent = fmtNum(p.stok);
      $('#oFisik').value = '';
      this.calc();
      $('#oFisik').focus();
    },
    calc() {
      const p = Admin.lookupMap[Admin.selects.o.getValue()];
      if (!p) return;
      const v = $('#oFisik').value;
      const el = $('#oSelisih');
      if (v === '') { el.textContent = '-'; el.className = 'v tnum'; return; }
      const s = Number(v) - p.stok;
      el.textContent = (s > 0 ? '+' : '') + fmtNum(s);
      el.className = 'v tnum' + (s > 0 ? ' plus' : s < 0 ? ' minus' : '');
      $('#oSesuaikan').checked = s !== 0;
    },
    reset() {
      Admin.selects.o.clear();
      $('#oFisik').value = ''; $('#oCatatan').value = ''; $('#oSesuaikan').checked = false;
      $('#oBox').classList.add('hidden');
    },
    async save() {
      const p = {
        tanggal: $('#oTgl').value, kode: Admin.selects.o.getValue(), stokFisik: $('#oFisik').value,
        petugas: $('#oPetugas').value.trim(), catatan: $('#oCatatan').value.trim(), sesuaikan: $('#oSesuaikan').checked
      };
      if (!p.tanggal || !p.kode || p.stokFisik === '' || !p.petugas) { toast('Lengkapi tanggal, barang, stok fisik, dan petugas.', 'err'); return; }
      const btn = $('#oBtn');
      busy(btn, true, 'Menyimpan...');
      try {
        const r = await adm('opnameSave', p);
        setPj(p.petugas);
        toast(r.message, 'ok');
        this.reset();
        this.load(1);
        Admin.refreshLookup();
      } catch (e) { alertErr(e); }
      finally { busy(btn, false); }
    },
    async load(page) {
      if (page) this.st.page = page;
      $('#oBody').innerHTML = loadingRow(9);
      try {
        const r = await adm('opnameList', { page: this.st.page, pageSize: 15, search: this.st.search, filter: this.st.filter });
        this.items = r.items; this.st.page = r.page;
        $('#oBody').innerHTML = r.items.length ? r.items.map((x, i) => `
          <tr>
            <td class="tnum">${fmtTgl(x.tanggal)}</td>
            <td><div class="nm">${esc(x.nama)}</div><div class="kode">${esc(x.kode)}</div></td>
            <td class="num">${fmtNum(x.sistem)}</td>
            <td class="num">${fmtNum(x.fisik)}</td>
            <td class="num fw-bold ${x.selisih > 0 ? 'text-success' : x.selisih < 0 ? 'text-danger' : ''}">${x.selisih > 0 ? '+' : ''}${fmtNum(x.selisih)}</td>
            <td><span class="pill ${x.penyesuaian === 'Stok Disesuaikan' ? 'pill-menipis' : 'pill-menunggu'}">${esc(x.penyesuaian)}</span></td>
            <td>${esc(x.petugas)}</td>
            <td class="small">${esc(x.catatan)}</td>
            <td class="act"><button class="btn btn-danger-soft btn-sm" onclick="Admin.Opname.remove(${i})" aria-label="Hapus"><span class="ms">delete</span></button></td>
          </tr>`).join('') : emptyRow(9, 'Belum ada riwayat opname yang cocok');
        renderFoot($('#oFoot'), r, (p) => this.load(p));
      } catch (e) { $('#oBody').innerHTML = emptyRow(9, 'Data gagal dimuat', errMsg(e)); }
    },
    async remove(i) {
      const x = this.items[i];
      const ok = await confirmDlg({
        title: 'Hapus riwayat opname?',
        html: `${esc(x.nama)} (${fmtTgl(x.tanggal)}).<br><span class="small muted">Stok barang tidak ikut berubah. Kalau perlu koreksi stok, lakukan opname baru.</span>`,
        confirmButtonText: 'Hapus riwayat'
      });
      if (!ok) return;
      try { const r = await adm('opnameDelete', { row: x.row, kode: x.kode }); toast(r.message, 'ok'); this.load(); }
      catch (e) { alertErr(e); }
    }
  };

  /* =============== LAPORAN OPNAME =============== */
  Admin.LapOpname = {
    rows: [], periode: '',
    async load(ev) {
      ev.preventDefault();
      const mulai = $('#loMulai').value, selesai = $('#loSelesai').value;
      if (!mulai || !selesai) { toast('Isi kedua tanggal.', 'err'); return; }
      const btn = $('#loBtn');
      busy(btn, true, 'Memuat...');
      try {
        this.rows = await adm('laporanOpname', { mulai, selesai });
        this.periode = `${fmtTgl(mulai)} sampai ${fmtTgl(selesai)}`;
        const has = this.rows.length > 0;
        $('#loPrint').classList.toggle('hidden', !has);
        $('#loXls').classList.toggle('hidden', !has);
        $('#loReport').innerHTML = `
          <div class="report-h">
            <div class="print-only fw-bold">BALAI DIKLAT KEAGAMAAN BANDUNG</div>
            <h3>Laporan Stok Opname</h3><p>Periode ${this.periode}</p>
          </div>` + (has ? `
          <div class="tbl-scroll"><table class="tbl">
            <thead><tr><th>Tanggal</th><th>Kode</th><th>Nama barang</th><th class="num">Sistem</th><th class="num">Fisik</th><th class="num">Selisih</th><th>Penyesuaian</th><th>Petugas</th><th>Catatan</th></tr></thead>
            <tbody>${this.rows.map(x => `<tr>
              <td class="tnum">${fmtTgl(x.tanggal)}</td><td class="kode">${esc(x.kode)}</td><td class="nm">${esc(x.nama)}</td>
              <td class="num">${fmtNum(x.sistem)}</td><td class="num">${fmtNum(x.fisik)}</td>
              <td class="num fw-bold ${x.selisih > 0 ? 'text-success' : x.selisih < 0 ? 'text-danger' : ''}">${x.selisih > 0 ? '+' : ''}${fmtNum(x.selisih)}</td>
              <td>${esc(x.penyesuaian)}</td><td>${esc(x.petugas)}</td><td class="small">${esc(x.catatan)}</td></tr>`).join('')}</tbody>
          </table></div>
          <p class="small muted mt-3 mb-0">${fmtNum(this.rows.length)} pengecekan, ${fmtNum(this.rows.filter(x => x.selisih !== 0).length)} ada selisih.</p>`
            : `<div class="empty"><span class="ms">inbox</span><b>Tidak ada stok opname pada periode ini</b></div>`);
      } catch (e) { alertErr(e); }
      finally { busy(btn, false); }
    },
    exportXls() {
      downloadXlsx(`Laporan_Stok_Opname_${today()}.xlsx`, 'Laporan Opname',
        ['Tanggal', 'Kode Barang', 'Nama Barang', 'Stok Sistem', 'Stok Fisik', 'Selisih', 'Penyesuaian', 'Petugas', 'Catatan'],
        this.rows.map(x => [x.tanggal, x.kode, x.nama, x.sistem, x.fisik, x.selisih, x.penyesuaian, x.petugas, x.catatan]),
        ['BALAI DIKLAT KEAGAMAAN BANDUNG', 'LAPORAN STOK OPNAME', 'Periode ' + this.periode]);
    }
  };

  /* =============== KARTU STOK =============== */
  Admin.Kartu = {
    data: null, periode: '',
    async load(ev) {
      ev.preventDefault();
      await Admin.refsReady;
      const kode = Admin.selects.ks.getValue(), mulai = $('#ksMulai').value, selesai = $('#ksSelesai').value;
      if (!kode || !mulai || !selesai) { toast('Pilih barang dan isi kedua tanggal.', 'err'); return; }
      const btn = $('#ksBtn');
      busy(btn, true, 'Memuat...');
      try {
        const d = await adm('kartuStok', { kode, mulai, selesai });
        this.data = d;
        this.periode = `${fmtTgl(mulai)} sampai ${fmtTgl(selesai)}`;
        $('#ksPrint').classList.remove('hidden');
        $('#ksXls').classList.remove('hidden');
        const s = esc(d.produk.satuan);
        $('#ksReport').innerHTML = `
          <div class="report-h">
            <div class="print-only fw-bold">BALAI DIKLAT KEAGAMAAN BANDUNG</div>
            <h3>Kartu Stok ${esc(d.produk.nama)}</h3><p>${esc(d.produk.kode)}. Periode ${this.periode}</p>
          </div>
          ${d.cocok ? '' : `<div class="alert-x warn no-print"><span class="ms">warning</span><div>Stok di Daftar Barang (${fmtNum(d.produk.stok)}) berbeda dengan hasil hitung seluruh riwayat (${fmtNum(d.saldoSemua)}). Biasanya karena ada stok awal yang diisi langsung di sheet tanpa catatan barang masuk. Lakukan stok opname untuk menyamakan.</div></div>`}
          <div class="ks-sum">
            <div><span>Stok awal</span><b>${fmtNum(d.stokAwal)}</b></div>
            <div><span>Total masuk</span><b class="text-success">${fmtNum(d.totalMasuk)}</b></div>
            <div><span>Total keluar</span><b class="text-danger">${fmtNum(d.totalKeluar)}</b></div>
            <div><span>Stok akhir</span><b>${fmtNum(d.stokAkhir)} <small class="muted fw-normal">${s}</small></b></div>
          </div>
          ${d.rows.length ? `<div class="tbl-scroll"><table class="tbl">
            <thead><tr><th>Tanggal</th><th>Keterangan</th><th class="num">Masuk</th><th class="num">Keluar</th><th class="num">Sisa</th></tr></thead>
            <tbody>
              <tr><td></td><td class="muted">Stok awal periode</td><td></td><td></td><td class="num fw-bold">${fmtNum(d.stokAwal)}</td></tr>
              ${d.rows.map(r => `<tr><td class="tnum">${fmtTgl(r.tanggal)}</td><td>${esc(r.ket)}</td>
                <td class="num text-success">${r.masuk ? fmtNum(r.masuk) : ''}</td><td class="num text-danger">${r.keluar ? fmtNum(r.keluar) : ''}</td>
                <td class="num fw-bold">${fmtNum(r.sisa)}</td></tr>`).join('')}
            </tbody></table></div>` : `<div class="empty"><span class="ms">inbox</span><b>Tidak ada transaksi pada periode ini</b></div>`}`;
      } catch (e) { alertErr(e); }
      finally { busy(btn, false); }
    },
    exportXls() {
      const d = this.data; if (!d) return;
      const rows = [['', 'Stok awal periode', '', '', d.stokAwal]].concat(d.rows.map(r => [r.tanggal, r.ket, r.masuk || '', r.keluar || '', r.sisa]));
      downloadXlsx(`Kartu_Stok_${d.produk.kode}_${today()}.xlsx`, 'Kartu Stok', ['Tanggal', 'Keterangan', 'Masuk', 'Keluar', 'Sisa'], rows,
        ['BALAI DIKLAT KEAGAMAAN BANDUNG', 'KARTU STOK ' + d.produk.nama.toUpperCase(), d.produk.kode + ', periode ' + this.periode]);
    }
  };

  /* =============== KELOLA PEGAWAI & ADMIN (SUPER ADMIN) =============== */
  Admin.Kelola = {
    admins: [],
    pegawai: [],
    admPegTs: null,

    enter() {
      if (!isSuperAdmin()) return;
      this.load();
    },

    async load() {
      $('#admList').innerHTML = `<div class="empty py-3"><span class="spin"></span></div>`;
      $('#pegList').innerHTML = loadingRow(3, 'Memuat daftar pegawai...');
      try {
        const [admins, pegawai] = await Promise.all([adm('adminList'), adm('pegawaiList')]);
        this.admins = admins || [];
        this.pegawai = pegawai || [];
        this.syncSharedPegawai();
        this.renderAdmins();
        this.renderPegawai();
      } catch (e) {
        $('#admList').innerHTML = `<div class="empty py-3"><span class="ms">cloud_off</span><b>Gagal memuat</b>${esc(errMsg(e))}</div>`;
        $('#pegList').innerHTML = emptyRow(3, 'Gagal memuat daftar pegawai', errMsg(e));
      }
    },

    syncSharedPegawai() {
      const names = this.pegawai.map(p => p.nama);
      Admin.pegawai = names;
      if (Admin.selects && Admin.selects.kp) {
        const cur = Admin.selects.kp.getValue();
        Admin.selects.kp.clearOptions();
        Admin.selects.kp.addOptions(names.map(n => ({ value: n, text: n })));
        if (cur) Admin.selects.kp.setValue(cur, true);
      }
    },

    renderAdmins() {
      const el = $('#admList');
      if (!this.admins.length) {
        el.innerHTML = `<div class="empty py-3"><span class="ms">person_off</span><b>Belum ada admin</b></div>`;
        return;
      }
      el.innerHTML = this.admins.map(a => {
        const isSuper = a.role === 'superadmin';
        return `
          <div class="adm-acc ${a.aktif ? '' : 'is-off'}">
            <div class="adm-acc-info">
              <div class="d-flex align-items-center gap-2 flex-wrap">
                <b>${esc(a.nama)}</b>
                ${isSuper ? '<span class="pill pill-disetujui">Super Admin</span>' : '<span class="pill pill-menunggu">Pengelola</span>'}
                ${!isSuper && !a.aktif ? '<span class="pill pill-batal">Nonaktif</span>' : ''}
              </div>
              <span class="small muted">${a.dibuat ? 'Terdaftar ' + fmtTgl(a.dibuat) : 'Akun utama'}</span>
            </div>
            <div class="adm-acc-acts">
              <button type="button" class="btn btn-ghost btn-sm" onclick="Admin.Kelola.openResetPw(${a.row})" title="Reset password" aria-label="Reset password ${esc(a.nama)}"><span class="ms">key</span></button>
              ${isSuper ? '' : `
                <button type="button" class="btn btn-ghost btn-sm" onclick="Admin.Kelola.toggleAdmin(${a.row})" title="${a.aktif ? 'Nonaktifkan akun' : 'Aktifkan akun'}" aria-label="${a.aktif ? 'Nonaktifkan' : 'Aktifkan'} ${esc(a.nama)}"><span class="ms">${a.aktif ? 'person_off' : 'person_check'}</span></button>
                <button type="button" class="btn btn-danger-soft btn-sm" onclick="Admin.Kelola.removeAdmin(${a.row})" title="Hapus akses admin" aria-label="Hapus akses ${esc(a.nama)}"><span class="ms">delete</span></button>`}
            </div>
          </div>`;
      }).join('');
    },

    renderPegawai() {
      const q = ($('#pegSearch') ? $('#pegSearch').value : '').trim().toLowerCase();
      const list = q ? this.pegawai.filter(p => p.nama.toLowerCase().includes(q)) : this.pegawai;
      $('#pegCount').textContent = `(${fmtNum(this.pegawai.length)})`;
      if (!list.length) {
        $('#pegList').innerHTML = emptyRow(3, q ? 'Pegawai tidak ditemukan' : 'Belum ada data pegawai');
        return;
      }
      $('#pegList').innerHTML = list.map((p, idx) => `
        <tr>
          <td class="tnum muted">${idx + 1}</td>
          <td class="fw-semibold">${esc(p.nama)}</td>
          <td class="text-end text-nowrap">
            <button type="button" class="btn btn-ghost btn-sm" onclick="Admin.Kelola.openPegForm(${p.row})" aria-label="Edit ${esc(p.nama)}" title="Edit nama"><span class="ms">edit</span></button>
            <button type="button" class="btn btn-danger-soft btn-sm" onclick="Admin.Kelola.removePegawai(${p.row})" aria-label="Hapus ${esc(p.nama)}" title="Hapus pegawai"><span class="ms">delete</span></button>
          </td>
        </tr>`).join('');
    },

    openPegForm(row) {
      const p = row ? this.pegawai.find(x => x.row === row) : null;
      $('#pegTitle').textContent = p ? 'Edit nama pegawai' : 'Tambah pegawai';
      $('#pegRow').value = p ? p.row : '';
      $('#pegNama').value = p ? p.nama : '';
      bootstrap.Modal.getOrCreateInstance($('#mdlPegawai')).show();
      setTimeout(() => $('#pegNama').focus(), 200);
    },

    async savePegawai(ev) {
      ev.preventDefault();
      const row = $('#pegRow').value;
      const nama = $('#pegNama').value.trim();
      if (!nama) { toast('Isi nama pegawai.', 'err'); return; }
      const btn = $('#pegBtn');
      busy(btn, true, 'Menyimpan...');
      try {
        const r = row ? await adm('pegawaiUpdate', { row: Number(row), nama }) : await adm('pegawaiAdd', { nama });
        bootstrap.Modal.getInstance($('#mdlPegawai')).hide();
        toast(r.message, 'ok');
        this.load();
      } catch (e) { alertErr(e); }
      finally { busy(btn, false); }
    },

    async removePegawai(row) {
      const p = this.pegawai.find(x => x.row === row);
      if (!p) return;
      const ok = await confirmDlg({
        title: 'Hapus pegawai?',
        html: `<b>${esc(p.nama)}</b> akan dihapus dari daftar pegawai.`,
        confirmButtonText: 'Hapus'
      });
      if (!ok) return;
      try {
        const r = await adm('pegawaiDelete', { row });
        toast(r.message, 'ok');
        this.load();
      } catch (e) { alertErr(e); }
    },

    openAddAdmin() {
      const existing = new Set(this.admins.map(a => a.nama.toLowerCase()));
      const candidates = this.pegawai.filter(p => !existing.has(p.nama.toLowerCase())).map(p => ({ value: p.nama, text: p.nama }));
      if (!candidates.length) {
        toast('Semua pegawai sudah terdaftar sebagai admin atau daftar pegawai masih kosong.', 'info');
        return;
      }
      if (!this.admPegTs) {
        this.admPegTs = new TomSelect('#admPegNama', {
          options: candidates, maxItems: 1, maxOptions: 80, create: false, persist: false,
          placeholder: 'Ketik nama pegawai', dropdownParent: 'body'
        });
      } else {
        this.admPegTs.clear(true);
        this.admPegTs.clearOptions();
        this.admPegTs.addOptions(candidates);
      }
      $('#admPw').value = '';
      bootstrap.Modal.getOrCreateInstance($('#mdlAdminAdd')).show();
    },

    async saveAdmin(ev) {
      ev.preventDefault();
      const nama = this.admPegTs ? this.admPegTs.getValue() : '';
      const password = $('#admPw').value;
      if (!nama) { toast('Pilih pegawai terlebih dahulu.', 'err'); return; }
      if (password.length < 6) { toast('Password minimal 6 karakter.', 'err'); return; }
      const btn = $('#admBtn');
      busy(btn, true, 'Menambahkan...');
      try {
        const r = await adm('adminAdd', { nama, password });
        bootstrap.Modal.getInstance($('#mdlAdminAdd')).hide();
        toast(r.message, 'ok');
        this.load();
      } catch (e) { alertErr(e); }
      finally { busy(btn, false); }
    },

    async toggleAdmin(row) {
      try {
        const r = await adm('adminToggle', { row });
        toast(r.message, 'ok');
        this.load();
      } catch (e) { alertErr(e); }
    },

    openResetPw(row) {
      const a = this.admins.find(x => x.row === row);
      if (!a) return;
      $('#apwRow').value = a.row;
      $('#apwInfo').innerHTML = `Reset password untuk <b>${esc(a.nama)}</b> (${a.role === 'superadmin' ? 'Super Admin' : 'Pengelola'}).`;
      $('#apwBaru').value = '';
      bootstrap.Modal.getOrCreateInstance($('#mdlAdminPw')).show();
      setTimeout(() => $('#apwBaru').focus(), 200);
    },

    async saveResetPw(ev) {
      ev.preventDefault();
      const row = Number($('#apwRow').value);
      const password = $('#apwBaru').value;
      if (password.length < 6) { toast('Password baru minimal 6 karakter.', 'err'); return; }
      const btn = $('#apwBtn');
      busy(btn, true, 'Menyimpan...');
      try {
        const r = await adm('adminResetPw', { row, password });
        bootstrap.Modal.getInstance($('#mdlAdminPw')).hide();
        toast(r.message, 'ok');
      } catch (e) { alertErr(e); }
      finally { busy(btn, false); }
    },

    async removeAdmin(row) {
      const a = this.admins.find(x => x.row === row);
      if (!a) return;
      const ok = await confirmDlg({
        title: 'Hapus akses admin?',
        html: `<b>${esc(a.nama)}</b> tidak lagi bisa login sebagai pengelola. Data pegawainya tetap tersimpan.`,
        confirmButtonText: 'Hapus akses'
      });
      if (!ok) return;
      try {
        const r = await adm('adminDelete', { row });
        toast(r.message, 'ok');
        this.load();
      } catch (e) { alertErr(e); }
    }
  };
