  /* ================= Portal publik ================= */
  const Portal = {
    data: null,          // { pegawai, produk }
    produkMap: {},
    namaTs: null,
    rows: [],            // { id, ts, jumlahEl }
    rowSeq: 0,
    status: { all: [], filter: 'Semua', search: '', page: 1, perPage: 10 },

    start() {
      $('#admin').classList.add('hidden');
      $('#portal').classList.remove('hidden');
      this.Flow.init();
      this.show('landing');
      if (this.started) return;
      this.started = true;
      $('#stSearch').addEventListener('input', () => {
        clearTimeout(this._t);
        this._t = setTimeout(() => { this.status.search = $('#stSearch').value.trim().toLowerCase(); this.status.page = 1; this.renderStatus(); }, 200);
      });
    },

    show(name) {
      $$('#portal .screen').forEach(s => s.classList.add('hidden'));
      $('#scr-' + name).classList.remove('hidden');
      window.scrollTo(0, 0);
      if (name === 'landing') this.Flow.resumeAuto();
      else this.Flow.suspendAuto();
      if (name === 'login') {
        this.loadLoginAccounts();
        setTimeout(() => $('#loginPw').focus(), 50);
      }
    },

    /* ---------- Animasi Alur Hero (Maskot Dusi) ---------- */
    Flow: {
      step: 1,
      paused: false,
      timer: null,
      moveTimer: null,
      inited: false,
      captions: [
        'Pilih nama & isi keperluan',
        'Pilih barang & jumlahnya',
        'Kirim langsung ke pengelola',
        'Disetujui oleh pengelola',
        'Cek status & ambil barang'
      ],

      init() {
        if (this.inited) return;
        const root = $('#heroFlow');
        if (!root) return;
        this.inited = true;

        const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (reduce) this.paused = true;

        $$('.flow-step', root).forEach(btn => {
          btn.addEventListener('click', () => {
            this.go(Number(btn.dataset.go), true);
            if (!this.paused) this.schedule();
          });
        });

        const toggle = $('#flowToggle');
        if (toggle) {
          toggle.addEventListener('click', () => {
            this.paused = !this.paused;
            this.syncPauseUi();
            if (this.paused) this.suspendAuto();
            else this.schedule();
          });
        }

        document.addEventListener('visibilitychange', () => {
          if (document.hidden) this.suspendAuto();
          else this.resumeAuto();
        });

        this.syncPauseUi();
        this.go(1, false);
      },

      syncPauseUi() {
        const root = $('#heroFlow');
        const toggle = $('#flowToggle');
        const ico = $('#flowToggleIco');
        if (!root) return;
        root.classList.toggle('is-paused', this.paused);
        if (toggle) {
          toggle.setAttribute('aria-pressed', String(this.paused));
          toggle.setAttribute('aria-label', this.paused ? 'Putar animasi alur' : 'Jeda animasi alur');
        }
        if (ico) ico.textContent = this.paused ? 'play_arrow' : 'pause';
      },

      go(n, animateMove) {
        const root = $('#heroFlow');
        if (!root) return;
        const changed = n !== this.step;
        this.step = n;
        root.dataset.step = String(n);

        const numEl = $('#flowNum');
        const capEl = $('#flowCaption');
        if (numEl) numEl.textContent = `${n}/5`;
        if (capEl) capEl.textContent = this.captions[n - 1] || '';

        $$('.flow-step', root).forEach(btn => {
          const active = Number(btn.dataset.go) === n;
          btn.classList.toggle('active', active);
          btn.setAttribute('aria-selected', String(active));
        });

        if (animateMove && changed) {
          clearTimeout(this.moveTimer);
          root.dataset.moving = '1';
          this.moveTimer = setTimeout(() => { delete root.dataset.moving; }, 540);
        }
      },

      schedule() {
        clearInterval(this.timer);
        if (this.paused) return;
        this.timer = setInterval(() => {
          const portalHidden = $('#portal').classList.contains('hidden');
          const landingHidden = $('#scr-landing').classList.contains('hidden');
          if (portalHidden || landingHidden || document.hidden) {
            this.suspendAuto();
            return;
          }
          const next = this.step >= 5 ? 1 : this.step + 1;
          this.go(next, true);
        }, 2800);
      },

      resumeAuto() {
        if (!this.inited || this.paused) return;
        this.schedule();
      },

      suspendAuto() {
        clearInterval(this.timer);
        this.timer = null;
      }
    },

    async ensureData(force) {
      if (this.data && !force) return this.data;
      this.data = await pub('portalData');
      this.produkMap = {};
      this.data.produk.forEach(p => { this.produkMap[p.kode] = p; });
      return this.data;
    },

    /* ---------- Form ---------- */
    async openForm(reset) {
      this.show('form');
      const btn = $('#btnKirim');
      if (!this.namaTs || reset || this.needReset) {
        this.needReset = false;
        busy(btn, true, 'Memuat daftar barang...');
        try {
          await this.ensureData(true);
        } catch (e) {
          busy(btn, false);
          alertErr(e, 'Daftar barang gagal dimuat');
          return;
        }
        busy(btn, false);
        this.buildForm();
      }
    },

    buildForm() {
      if (this.namaTs) this.namaTs.destroy();
      $('#reqNama').innerHTML = '';
      this.namaTs = makeNamaSelect($('#reqNama'), this.data.pegawai, () => this.updateSummary());
      $('#reqKeperluan').value = '';
      $('#reqCatatan').value = '';
      $('#reqWebsite').value = '';
      this.rows.forEach(r => r.ts.destroy());
      this.rows = [];
      $('#itemRows').innerHTML = '';
      this.renderQuickPick();
      this.addItem();
      this.updateSummary();
    },

    renderQuickPick() {
      const box = $('#quickPickBox'), wrap = $('#quickPickChips');
      if (!box || !wrap || !this.data || !this.data.produk) return;
      const top = this.data.produk.filter(p => p.stok > 0).slice(0, 5);
      if (!top.length) { box.classList.add('hidden'); return; }
      box.classList.remove('hidden');
      wrap.innerHTML = top.map(p =>
        `<button type="button" class="qp-chip" data-kode="${esc(p.kode)}">+ ${esc(p.nama)}</button>`
      ).join('');
      $$('.qp-chip', wrap).forEach(b => b.onclick = () => this.pickQuick(b.dataset.kode));
      this.syncQuickPick();
    },

    pickQuick(kode) {
      const existing = this.rows.find(r => r.ts.getValue() === kode);
      if (existing) {
        const next = Math.max(1, Number(existing.qty.value || 0) + 1);
        existing.qty.value = next;
        this.checkRow(existing);
        this.updateSummary();
        return;
      }
      const empty = this.rows.find(r => !r.ts.getValue());
      if (empty) {
        empty.ts.setValue(kode, true);
        empty.qty.value = 1;
        this.checkRow(empty);
        this.updateSummary();
        return;
      }
      this.addItem(kode, 1);
    },

    syncQuickPick() {
      const wrap = $('#quickPickChips');
      if (!wrap) return;
      const totals = {};
      this.rows.forEach(r => {
        const k = r.ts.getValue();
        if (k) totals[k] = (totals[k] || 0) + Number(r.qty.value || 0);
      });
      $$('.qp-chip', wrap).forEach(b => {
        const k = b.dataset.kode;
        const p = this.produkMap[k];
        const qty = totals[k] || 0;
        b.classList.toggle('active', qty > 0);
        b.textContent = qty > 0 ? `✓ ${p ? p.nama : k} (${fmtNum(qty)})` : `+ ${p ? p.nama : k}`;
      });
    },

    addItem(prefillKode, prefillQty) {
      if (this.rows.length >= 15) { toast('Maksimal 15 barang dalam satu permintaan.', 'info'); return; }
      const id = 'it' + (++this.rowSeq);
      const wrap = document.createElement('div');
      wrap.className = 'item-row';
      wrap.id = id;
      wrap.innerHTML = `
        <div><select aria-label="Barang"></select></div>
        <div>
          <div class="qty-stepper">
            <button type="button" class="step-minus" aria-label="Kurangi jumlah">−</button>
            <input type="number" min="1" step="1" class="form-control tnum" placeholder="0" aria-label="Jumlah">
            <button type="button" class="step-plus" aria-label="Tambah jumlah">+</button>
          </div>
          <div class="satuan"></div>
        </div>
        <button type="button" class="btn btn-ghost btn-icon" aria-label="Hapus baris"><span class="ms">close</span></button>
        <div class="item-warn hidden"><span class="ms">info</span><span></span></div>`;
      $('#itemRows').appendChild(wrap);
      const sel = wrap.querySelector('select');
      const qty = wrap.querySelector('input');
      const row = { id, wrap, qty };
      row.ts = makeProdukSelect(sel, this.data.produk, () => {
        if (row.ts.getValue() && !qty.value) qty.value = 1;
        this.checkRow(row); this.updateSummary();
      });
      qty.addEventListener('input', () => { this.checkRow(row); this.updateSummary(); });
      wrap.querySelector('.step-minus').onclick = () => {
        const cur = Number(qty.value || 0);
        if (cur > 1) { qty.value = cur - 1; this.checkRow(row); this.updateSummary(); }
      };
      wrap.querySelector('.step-plus').onclick = () => {
        const cur = Number(qty.value || 0);
        qty.value = cur + 1; this.checkRow(row); this.updateSummary();
      };
      wrap.querySelector('.btn-icon').onclick = () => this.removeItem(row);
      this.rows.push(row);
      if (prefillKode) {
        row.ts.setValue(prefillKode, true);
        qty.value = prefillQty || 1;
        this.checkRow(row);
        this.updateSummary();
      } else if (this.rows.length > 1) {
        row.ts.focus();
      }
    },

    removeItem(row) {
      if (this.rows.length === 1) {
        row.ts.clear(); row.qty.value = ''; this.checkRow(row); this.updateSummary(); return;
      }
      row.ts.destroy();
      row.wrap.remove();
      this.rows = this.rows.filter(r => r !== row);
      this.updateSummary();
    },

    checkRow(row) {
      const p = this.produkMap[row.ts.getValue()];
      const warn = row.wrap.querySelector('.item-warn');
      row.wrap.querySelector('.satuan').textContent = p ? p.satuan : '';
      const q = Number(row.qty.value || 0);
      // total permintaan barang yang sama di form ini
      const total = p ? this.rows.filter(r => r.ts.getValue() === p.kode).reduce((s, r) => s + Number(r.qty.value || 0), 0) : 0;
      if (p && q > 0 && total > p.stok) {
        warn.querySelector('span:last-child').textContent = p.stok <= 0
          ? 'Stok barang ini sedang kosong. Permintaan tetap tercatat dengan status Ditangguhkan sampai stok tersedia.'
          : `Melebihi stok (${fmtNum(p.stok)} ${p.satuan}). Permintaan akan Ditangguhkan sampai stok cukup.`;
        warn.classList.remove('hidden');
      } else {
        warn.classList.add('hidden');
      }
    },

    updateSummary() {
      const nama = this.namaTs ? this.namaTs.getValue() : '';
      $('#sumWho').textContent = nama || 'Nama belum dipilih';
      const items = this.rows.map(r => ({ p: this.produkMap[r.ts.getValue()], q: Number(r.qty.value || 0) })).filter(x => x.p);
      $('#sumList').innerHTML = items.map(x => {
        const kurang = x.q > x.p.stok;
        return `<li><span>${esc(x.p.nama)}</span><span class="tnum ${kurang ? 'text-warning-emphasis fw-semibold' : ''}">${x.q ? fmtNum(x.q) : '-'} ${esc(x.p.satuan)}</span></li>`;
      }).join('');
      $('#sumEmpty').classList.toggle('hidden', items.length > 0);
      const mCount = $('#mSumCount');
      if (mCount) {
        const totalQty = items.reduce((s, x) => s + (x.q || 0), 0);
        mCount.textContent = items.length ? `${items.length} jenis (${fmtNum(totalQty)} unit)` : 'Belum ada barang';
      }
      this.syncQuickPick();
    },

    async submit(ev) {
      ev.preventDefault();
      const nama = this.namaTs.getValue();
      const keperluan = $('#reqKeperluan').value.trim();
      if (!nama) { toast('Pilih nama pemohon dulu.', 'err'); this.namaTs.focus(); return; }
      if (!keperluan) { toast('Isi keperluan permintaan.', 'err'); $('#reqKeperluan').focus(); return; }
      const items = [];
      for (const r of this.rows) {
        const kode = r.ts.getValue();
        const q = Number(r.qty.value || 0);
        if (!kode && !r.qty.value) continue;
        if (!kode) { toast('Ada baris yang barangnya belum dipilih.', 'err'); r.ts.focus(); return; }
        if (!(q > 0) || Math.floor(q) !== q) { toast('Isi jumlah dengan angka bulat lebih dari 0.', 'err'); r.qty.focus(); return; }
        items.push({ kode, jumlah: q });
      }
      if (!items.length) { toast('Tambahkan minimal satu barang.', 'err'); return; }

      const btn = $('#btnKirim'), btnM = $('#btnKirimMobile');
      busy(btn, true, 'Mengirim...');
      if (btnM) busy(btnM, true, 'Mengirim...');
      try {
        const res = await pub('submitPermintaan', {
          nama, keperluan, catatan: $('#reqCatatan').value.trim(), items, website: $('#reqWebsite').value
        });
        this.showSuccess(res);
      } catch (e) {
        alertErr(e, 'Permintaan belum terkirim');
      } finally {
        busy(btn, false);
        if (btnM) busy(btnM, false);
      }
    },

    showSuccess(res) {
      $('#okWho').textContent = 'Atas nama ' + (res.nama || '');
      $('#okNo').textContent = res.no;
      const tangguh = res.items.filter(i => i.status === 'Ditangguhkan').length;
      $('#okItems').innerHTML = res.items.map(i => `
        <div class="receipt-item">
          <div><b>${esc(i.barang)}</b><small>${fmtNum(i.jumlah)} ${esc(i.satuan)}${i.ket ? '. ' + esc(i.ket) : ''}</small></div>
          <div>${pillStatus(i.status)}</div>
        </div>`).join('') +
        (tangguh ? `<div class="alert-x warn mt-3"><span class="ms">info</span><div>${tangguh} barang ditangguhkan karena stok belum cukup. Pengelola akan memprosesnya setelah stok diisi.</div></div>` : '');
      this.needReset = true; // form dikosongkan saat dibuka lagi
      this.show('success');
    },

    /* ---------- Status ---------- */
    openStatus(prefillNo) {
      this.show('status');
      if (prefillNo === true && $('#okNo').textContent) {
        $('#stSearch').value = $('#okNo').textContent;
        this.status.search = $('#okNo').textContent.toLowerCase();
      }
      this.loadStatus();
    },

    async loadStatus() {
      $('#stList').innerHTML = `<div class="empty"><span class="spin"></span><p class="mt-2">Memuat status permintaan...</p></div>`;
      try {
        this.status.all = await pub('statusList');
        this.status.page = 1;
        this.renderStatus();
      } catch (e) {
        $('#stList').innerHTML = `<div class="empty"><span class="ms">cloud_off</span><b>Status belum bisa dimuat</b>${esc(errMsg(e))}</div>`;
      }
    },

    renderStatus() {
      const st = this.status;
      const groups = {}, order = [];
      st.all.forEach(x => {
        if (!groups[x.no]) { groups[x.no] = { no: x.no, nama: x.nama, waktu: x.waktu, keperluan: x.keperluan, items: [] }; order.push(x.no); }
        groups[x.no].items.push(x);
      });
      const counts = { Semua: order.length, Menunggu: 0, Ditangguhkan: 0, Disetujui: 0, Dibatalkan: 0 };
      order.forEach(no => {
        const seen = {};
        groups[no].items.forEach(i => { if (!seen[i.status]) { counts[i.status] = (counts[i.status] || 0) + 1; seen[i.status] = 1; } });
      });
      $('#stChips').innerHTML = ['Semua', 'Menunggu', 'Ditangguhkan', 'Disetujui', 'Dibatalkan'].map(k =>
        `<button class="chip ${st.filter === k ? 'active' : ''}" data-f="${k}">${k} <span class="n">${counts[k] || 0}</span></button>`).join('');
      $$('#stChips .chip').forEach(b => b.onclick = () => { st.filter = b.dataset.f; st.page = 1; this.renderStatus(); });

      const q = st.search;
      const list = order.map(no => groups[no]).filter(g => {
        if (st.filter !== 'Semua' && !g.items.some(i => i.status === st.filter)) return false;
        if (q && !(g.no.toLowerCase().includes(q) || g.nama.toLowerCase().includes(q) || g.items.some(i => i.barang.toLowerCase().includes(q)))) return false;
        return true;
      });

      if (!list.length) {
        $('#stList').innerHTML = `<div class="empty"><span class="ms">search_off</span><b>Tidak ada permintaan yang cocok</b>Coba kata kunci lain atau pilih filter Semua.</div>`;
        $('#stPager').innerHTML = '';
        return;
      }
      const pages = Math.ceil(list.length / st.perPage);
      st.page = Math.min(st.page, pages);
      const slice = list.slice((st.page - 1) * st.perPage, st.page * st.perPage);
      $('#stList').innerHTML = slice.map(g => `
        <article class="req-card">
          <div class="req-head">
            <div><span class="req-no">${esc(g.no)}</span><br><b>${esc(g.nama)}</b>
              <div class="kep">${esc(g.keperluan)}</div></div>
            <div class="meta text-end">${fmtTgl(g.waktu)}</div>
          </div>
          <div class="req-items">
            ${g.items.map(i => `
              <div class="req-item">
                <div><div class="nm">${esc(i.barang)}</div><div class="qty">${fmtNum(i.jumlah)} ${esc(i.satuan)}</div></div>
                <div>${pillStatus(i.status)}</div>
                ${i.ket || i.waktuProses ? `<div class="ket">${esc(i.ket)}${i.waktuProses ? ` <span class="muted">(${fmtTgl(i.waktuProses)})</span>` : ''}</div>` : ''}
              </div>`).join('')}
          </div>
        </article>`).join('');
      $('#stPager').innerHTML = pages > 1 ? `
        <button class="btn btn-ghost btn-sm" ${st.page <= 1 ? 'disabled' : ''} data-p="-1"><span class="ms">chevron_left</span> Sebelumnya</button>
        <span class="align-self-center small muted">Halaman ${st.page} dari ${pages}</span>
        <button class="btn btn-ghost btn-sm" ${st.page >= pages ? 'disabled' : ''} data-p="1">Berikutnya <span class="ms">chevron_right</span></button>` : '';
      $$('#stPager [data-p]').forEach(b => b.onclick = () => { st.page += Number(b.dataset.p); this.renderStatus(); window.scrollTo(0, 0); });
    },

    /* ---------- Login ---------- */
    async loadLoginAccounts() {
      const sel = $('#loginNama');
      if (!sel) return;
      const prev = sel.value;
      if (!sel.options.length) {
        sel.innerHTML = `<option value="${esc(CFG.defaultPj)}">${esc(CFG.defaultPj)} (Super Admin)</option>`;
      }
      try {
        const list = await pub('loginAccounts');
        if (Array.isArray(list) && list.length) {
          sel.innerHTML = list.map(a =>
            `<option value="${esc(a.nama)}">${esc(a.nama)}${a.role === 'superadmin' ? ' (Super Admin)' : ''}</option>`
          ).join('');
          if (prev && list.some(a => a.nama === prev)) sel.value = prev;
        }
      } catch (e) { }
    },

    togglePw() {
      const i = $('#loginPw');
      i.type = i.type === 'password' ? 'text' : 'password';
      $('#pwEye').textContent = i.type === 'password' ? 'visibility' : 'visibility_off';
    },

    async login(ev) {
      ev.preventDefault();
      const nama = ($('#loginNama') && $('#loginNama').value) || CFG.defaultPj;
      const pw = $('#loginPw').value;
      const err = $('#loginErr');
      err.classList.add('hidden');
      if (!pw) { $('#loginPw').focus(); return; }
      const btn = $('#btnLogin');
      busy(btn, true, 'Memeriksa...');
      try {
        const r = await gsr('login', pw, nama);
        if (r.success) {
          App.token = r.token;
          App.user = r.user || { nama, role: 'admin' };
          store.set('simpel_token', r.token);
          if (App.user.nama) store.set('simpel_pj', App.user.nama);
          $('#loginPw').value = '';
          Admin.start();
        } else {
          err.textContent = r.message;
          err.classList.remove('hidden');
          $('#loginPw').select();
        }
      } catch (e) {
        err.textContent = errMsg(e);
        err.classList.remove('hidden');
      } finally {
        busy(btn, false);
      }
    }
  };
