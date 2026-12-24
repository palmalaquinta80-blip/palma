/* PALMA STAYS · talks to the Apps Script backend, or to a built in demo when not configured. */
(function () {
  var cfg = window.PALMA_CONFIG || {};
  var DEMO = !cfg.API_URL || !cfg.CLIENT_ID || /[?&]demo=1/.test(location.search);
  var TOKEN_KEY = 'palma_token';

  // ------------------------------------------------------------ token (real mode)
  function getToken() {
    try { return sessionStorage.getItem(TOKEN_KEY) || ''; } catch (e) { return memToken; }
  }
  var memToken = '';
  function setToken(t) {
    memToken = t || '';
    try { t ? sessionStorage.setItem(TOKEN_KEY, t) : sessionStorage.removeItem(TOKEN_KEY); } catch (e) {}
  }
  function tokenExpired(t) {
    try {
      var p = JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      return !p.exp || p.exp * 1000 < Date.now() + 60000;
    } catch (e) { return true; }
  }

  function realCall(action, data) {
    var token = getToken();
    if (!token || tokenExpired(token)) return Promise.reject({ code: 'auth', message: 'Please sign in.' });
    return fetch(cfg.API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },   // simple request, no CORS preflight
      body: JSON.stringify({ token: token, action: action, data: data || {} }),
      redirect: 'follow'
    }).then(function (r) { return r.json(); }, function () {
      throw { code: 'network', message: 'Could not reach Palma. Check your connection.' };
    }).then(function (res) {
      if (!res.ok) throw res.error || { code: 'server', message: 'Something went wrong.' };
      return res.data;
    });
  }

  // ------------------------------------------------------------ demo backend
  var demo = null;
  var DEMO_KEY = 'palma_demo_v10';

  function iso(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function plus(isoStr, n) { var p = isoStr.split('-'); var d = new Date(+p[0], +p[1] - 1, +p[2]); d.setDate(d.getDate() + n); return iso(d); }
  function nights(a, b) { var pa = a.split('-'), pb = b.split('-'); return Math.round((new Date(+pb[0], +pb[1] - 1, +pb[2]) - new Date(+pa[0], +pa[1] - 1, +pa[2])) / 86400000); }

  function demoSeed() {
    var t = iso(new Date());
    var users = [
      { email: 'parents@example.com', name: 'Greg and Lori', role: 'admin', notify: 'email', phone: '', home: '', photo: '', member: '' },
      { email: 'dulce@example.com', name: 'Dulce and Jordan', role: 'family', notify: 'email', phone: '', home: '', photo: '', member: '' },
      { email: 'maile@example.com', name: 'Maile', role: 'family', notify: 'email', phone: '', home: '', photo: '', member: '' },
      { email: 'maren@example.com', name: 'Maren', role: 'family', notify: 'email', phone: '', home: '', photo: '', member: '' },
      { email: 'callie@example.com', name: 'Callie', role: 'family', notify: 'email', phone: '', home: '', photo: '', member: '' },
      { email: 'hayden@example.com', name: 'Hayden', role: 'family', notify: 'email', phone: '', home: '', photo: '', member: '' }
    ];
    function bk(id, email, name, s, e, rooms, status, guests, who, note) {
      return { id: id, email: email, name: name, start: plus(t, s), end: plus(t, e), rooms: rooms, status: status,
               guests: guests, who: who || '', note: note || '', adminNote: '', modified: false, createdAt: new Date().toISOString(), extras: {} };
    }
    return {
      user: null,
      users: users,
      rooms: [
        { id: 'primary', name: 'Master', beds: 'King', sleeps: 2, bookable: true, active: true },
        { id: 'gs2', name: 'Office', beds: 'King', sleeps: 2, bookable: true, active: true },
        { id: 'gs3', name: 'Guest Room', beds: 'Queen', sleeps: 2, bookable: true, active: true },
        { id: 'casA', name: 'Casita', beds: 'Queen', sleeps: 2, bookable: true, active: true },
        { id: 'casB', name: 'Casita Addition', beds: 'King', sleeps: 2, bookable: true, active: false }
      ],
      bookings: [
        bk('D1', 'parents@example.com', 'Greg and Lori', -2, 6, ['primary'], 'approved', 2),
        bk('D2', 'dulce@example.com', 'Dulce and Jordan', 2, 5, ['gs3'], 'approved', 2),
        Object.assign(bk('D3', 'maren@example.com', 'Maren', 6, 8, ['casA'], 'approved', 2, 'Maren, Max'), { extras: { airbed: 1 } }),
        bk('D4', 'hayden@example.com', 'Hayden', 5, 8, ['gs2'], 'pending', 2, 'Hayden and a friend', 'Golf with Dad Saturday if he is in.'),
        bk('D5', 'callie@example.com', 'Callie', 6, 9, ['WHOLE'], 'pending', 6, 'Callie, Clay and friends', 'Hoping for the whole place.'),
        bk('D6', 'maile@example.com', 'Maile', 12, 16, ['gs2'], 'approved', 2, 'Maile, Max'),
        bk('D7', 'parents@example.com', 'Greg and Lori', 16, 19, ['primary'], 'approved', 2),
        bk('D10', 'maren@example.com', 'Maren', 20, 23, ['WHOLE'], 'approved', 8, 'Maren and friends'),
        bk('D8', 'hayden@example.com', 'Hayden', -40, -37, ['casA'], 'approved', 2, 'Hayden and a friend'),
        bk('D9', 'hayden@example.com', 'Hayden', -18, -16, ['WHOLE'], 'approved', 8, 'Hayden and friends')
      ],
      info: [{"section": "Emergency", "title": "Emergency", "detail": "Call 911 first for anything serious.", "phone": "911", "link": ""}, {"section": "Check in and out", "title": "Check in", "detail": "From 4:00 PM.", "phone": "", "link": ""}, {"section": "Check in and out", "title": "Check out", "detail": "By 11:00 AM. Strip the beds and start the towels.", "phone": "", "link": ""}, {"section": "Front gate", "title": "Getting through the gate", "detail": "Sample text. The real house info loads from the Sheet once Palma is live.", "phone": "", "link": ""}],
      settings: { maxNights: 14, minNoticeDays: 0, checkIn: '4:00 PM', checkOut: '11:00 AM',
                  houseRules: 'Strip the beds and start the towels before you go. Leave a note in the guest book.', cleaningDays: 1 },
      extras: [
        { id: 'airbed', name: 'Air mattress', qty: 1, note: 'Queen size', active: true },
        { id: 'crib', name: 'Crib or pack and play', qty: 1, note: '', active: true },
        { id: 'highchair', name: 'High chair', qty: 1, note: '', active: true }
      ],
      checklists: [
        { name: 'Opening the house', steps: ['Turn off the alarm', 'Set the AC or heat to a comfortable temperature', 'Open the blinds and turn on the water heater if it was off', 'Check the fridge and pantry, make a grocery run', 'Turn on the pool or spa heat if you want it', 'Walk the house and tell Greg and Lori about anything broken or leaking'] },
        { name: 'Closing the house', steps: ['Strip the beds and start the sheets and towels', 'Run the dishwasher and put away dishes', 'Empty the fridge of anything that will spoil', 'Take out the trash and recycling, bins out of sight unless it is pickup day', 'Set the AC to away (about 85 in summer) or turn the heat down', 'Turn off lights, fans, the pool or spa heat and the water heater if asked', 'Close and lock every window, door and the garage', 'Set the alarm on the way out'] }
      ]
    };
  }
  function applyPrivate(db) {
    var p = window.PALMA_DEMO_PRIVATE;
    if (!p) return db;
    if (p.info) db.info = p.info;
    db.users.forEach(function (u) { var x = p.users && p.users[u.email]; if (x) { u.phone = x.phone; u.home = x.home; u.member = x.member; } });
    return db;
  }
  function loadDemo() {
    if (demo) return demo;
    try { demo = JSON.parse(localStorage.getItem(DEMO_KEY) || 'null'); } catch (e) { demo = null; }
    if (!demo) demo = applyPrivate(demoSeed());
    return demo;
  }
  function saveDemo() { try { localStorage.setItem(DEMO_KEY, JSON.stringify(demo)); } catch (e) {} }

  function clashes(a, b) {
    if (!(a.start < b.end && b.start < a.end)) return false;
    if (a.rooms[0] === 'WHOLE' || b.rooms[0] === 'WHOLE') return true;
    return a.rooms.some(function (r) { return b.rooms.indexOf(r) >= 0; });
  }
  function err(code, message) { return { code: code, message: message }; }
  function demoExtras(db, req) {
    var out = {};
    Object.keys(req || {}).forEach(function (id) {
      var n = parseInt(req[id], 10) || 0; if (n <= 0) return;
      var item = db.extras.filter(function (x) { return x.id === id && x.active !== false; })[0];
      if (!item) throw err('invalid', 'One of the extras is no longer offered.');
      if (n > item.qty) throw err('invalid', 'The house only has ' + item.qty + ' ' + item.name.toLowerCase() + '.');
      out[id] = n;
    });
    return out;
  }
  function demoShort(db, rec) {
    return Object.keys(rec.extras || {}).filter(function (id) {
      var item = db.extras.filter(function (x) { return x.id === id; })[0]; if (!item) return false;
      var taken = db.bookings.reduce(function (n, o) {
        return n + (o.id !== rec.id && o.status === 'approved' && o.start < rec.end && rec.start < o.end ? ((o.extras || {})[id] || 0) : 0);
      }, 0);
      return taken + rec.extras[id] > item.qty;
    }).map(function (id) { return db.extras.filter(function (x) { return x.id === id; })[0].name; }).join(', ');
  }
  function footprint(db, b) {
    var out = [b], n = db.settings.cleaningDays == null ? 1 : db.settings.cleaningDays;
    var admin = db.users.some(function (x) { return x.email === b.email && x.role === 'admin'; });
    if (n && b.rooms[0] === 'WHOLE' && !admin) out.push({ start: b.end, end: plus(b.end, n), rooms: ['WHOLE'] });
    return out;
  }
  function blocks(db, a, b) {
    return footprint(db, a).some(function (x) { return footprint(db, b).some(function (y) { return clashes(x, y); }); });
  }

  function demoStay(u, d, rooms, s) {
    var today = iso(new Date());
    if (!d.start || !d.end) throw err('invalid', 'Pick an arrival and a leaving date.');
    if (d.end <= d.start) throw err('invalid', 'Leaving date must be after the arrival date.');
    if (u.role !== 'admin') {
      if (d.start < today) throw err('invalid', 'Arrival date has already passed.');
      if (nights(d.start, d.end) > s.maxNights) throw err('invalid', 'Stays are ' + s.maxNights + ' nights max. Ask Greg and Lori about longer ones.');
    }
    var want = d.rooms || [];
    if (want.indexOf('WHOLE') >= 0) return { start: d.start, end: d.end, rooms: ['WHOLE'] };
    var ok = rooms.filter(function (r) { return r.active !== false && (u.role === 'admin' || r.bookable); }).map(function (r) { return r.id; });
    var ids = want.filter(function (id) { return ok.indexOf(id) >= 0; });
    if (!ids.length) throw err('invalid', 'Pick the whole house or at least one open room.');
    return { start: d.start, end: d.end, rooms: ids };
  }

  function demoCall(action, data) {
    var db = loadDemo();
    var u = db.user && db.users.filter(function (x) { return x.email === db.user; })[0];
    return new Promise(function (resolve, reject) {
      setTimeout(function () {
        try {
          if (!u) throw err('auth', 'Please sign in.');
          var isAdmin = u.role === 'admin';
          var d = data || {};
          var out;
          if (action === 'bootstrap') {
            out = {
              me: { email: u.email, name: u.name, role: u.role, notify: u.notify, phone: u.phone, home: u.home || '', photo: u.photo || '', member: u.member || '' },
              rooms: db.rooms, info: db.info, settings: db.settings, textsEnabled: false, today: iso(new Date()),
              extras: (db.extras || []).filter(function (x) { return isAdmin || x.active !== false; }), checklists: db.checklists || [],
              wifi: { name: 'Palma Sample', password: 'SampleOnly' },
              family: db.users.filter(function (x) { return x.role !== 'admin'; }).map(function (x) { return { name: x.name, home: x.home || '', phone: x.phone || '', photo: x.photo || '' }; }),
              members: isAdmin ? db.users.map(function (x) { return { email: x.email, name: x.name }; }) : [],
              bookings: db.bookings.filter(function (b) {
                var mine = b.email === u.email;
                return b.status === 'approved' || b.status === 'pending' || mine || isAdmin;
              }).map(function (b) {
                var c = JSON.parse(JSON.stringify(b)); c.mine = b.email === u.email;
                c.owner = db.users.some(function (x) { return x.email === b.email && x.role === 'admin'; });
                if (!c.mine && !isAdmin) { delete c.note; delete c.adminNote; delete c.email; }
                return c;
              })
            };
          } else if (action === 'createRequest') {
            var stay = demoStay(u, d, db.rooms, db.settings);
            if (isAdmin && d.forEmail === 'OTHER' && !String(d.friendName || '').trim()) throw err('invalid', 'Add the friend\'s name.');
            var owner = isAdmin && d.forEmail === 'OTHER' ? { email: 'friends', name: String(d.friendName).trim().slice(0, 60) }
              : isAdmin && d.forEmail ? db.users.filter(function (x) { return x.email === d.forEmail; })[0] || u : u;
            var draft = { id: '', email: owner.email, start: stay.start, end: stay.end, rooms: stay.rooms };
            var hit = db.bookings.filter(function (b) { return b.status === 'approved' && blocks(db, draft, b); });
            if (hit.length) throw err('conflict', 'Not open: ' + hit.map(function (b) { return clashes(draft, b) ? b.name : 'the cleaning day around ' + b.name + '\'s stay'; }).join(', ') + '. Pick other dates or rooms.');
            var rec = { id: 'D' + Date.now(), email: owner.email, name: owner.name, start: stay.start, end: stay.end, rooms: stay.rooms,
                        guests: Math.max(1, parseInt(d.guests, 10) || 1), who: d.who || '', note: d.note || '',
                        status: isAdmin ? 'approved' : 'pending', adminNote: '', modified: false, createdAt: new Date().toISOString(),
                        extras: demoExtras(db, d.extras) };
            var shortX = demoShort(db, rec);
            if (shortX) throw err('conflict', 'Already spoken for on those dates: ' + shortX + '.');
            db.bookings.push(rec); out = { id: rec.id, status: rec.status };
          } else if (action === 'cancel') {
            var c = db.bookings.filter(function (b) { return b.id === d.id; })[0];
            if (!c) throw err('not_found', 'That request no longer exists.');
            if (c.email !== u.email && !isAdmin) throw err('forbidden', 'You can only cancel your own stays.');
            c.status = 'cancelled'; out = { id: c.id, status: c.status };
          } else if (action === 'decide') {
            if (!isAdmin) throw err('forbidden', 'Only Greg and Lori can do that.');
            var r = db.bookings.filter(function (b) { return b.id === d.id; })[0];
            if (!r) throw err('not_found', 'That request no longer exists.');
            var before = r.start + r.end + r.rooms.join();
            if (d.start || d.end || d.rooms) {
              var st = demoStay(u, { start: d.start || r.start, end: d.end || r.end, rooms: d.rooms || r.rooms }, db.rooms, db.settings);
              r.start = st.start; r.end = st.end; r.rooms = st.rooms;
            }
            if (d.guests) r.guests = Math.max(1, parseInt(d.guests, 10) || 1);
            if (d.extras != null) { var nx = demoExtras(db, d.extras); if (JSON.stringify(nx) !== JSON.stringify(r.extras || {})) { r.extras = nx; r.modified = true; } }
            if (before !== r.start + r.end + r.rooms.join()) r.modified = true;
            if (d.adminNote != null) r.adminNote = d.adminNote;
            var ns = d.decision === 'approve' ? 'approved' : d.decision === 'decline' ? 'declined' : r.status;
            if (ns === 'approved') {
              var hit2 = db.bookings.filter(function (b) { return b.id !== r.id && b.status === 'approved' && blocks(db, r, b); });
              if (hit2.length) throw err('conflict', 'Clashes with ' + hit2.map(function (b) { return b.name; }).join(', ') + '. Change the dates or rooms first.');
              var short2 = demoShort(db, r);
              if (short2) throw err('conflict', 'Extras already promised to another stay: ' + short2 + '. Lower them first.');
            }
            r.status = ns; out = { id: r.id, status: r.status };
          } else if (action === 'setExtraActive') {
            if (!isAdmin) throw err('forbidden', 'Only Greg and Lori can do that.');
            var xi = db.extras.filter(function (x) { return x.id === d.id; })[0];
            if (!xi) throw err('not_found', 'That item is not on the Extras tab.');
            xi.active = d.active === true; out = { id: xi.id, active: xi.active };
          } else if (action === 'setRoomActive') {
            if (!isAdmin) throw err('forbidden', 'Only Greg and Lori can do that.');
            var rm = db.rooms.filter(function (x) { return x.id === d.id; })[0];
            if (!rm) throw err('not_found', 'That room does not exist.');
            if (!d.active) {
              var t0 = iso(new Date());
              var using = db.bookings.filter(function (b) { return (b.status === 'approved' || b.status === 'pending') && b.end > t0 && b.rooms.indexOf(rm.id) >= 0; });
              if (using.length) throw err('conflict', rm.name + ' has upcoming stays (' + using.map(function (b) { return b.name; }).join(', ') + '). Move or cancel them first.');
            }
            rm.active = !!d.active; out = { id: rm.id, active: rm.active };
          } else if (action === 'saveProfile') {
            var ph = String(d.phone || '').replace(/[^\d+]/g, '');
            if (ph && !/^\+?\d{10,15}$/.test(ph)) throw err('invalid', 'That mobile number does not look right.');
            if ((d.notify === 'text' || d.notify === 'both') && !ph) throw err('invalid', 'Add a mobile number for texts.');
            u.notify = d.notify || 'email'; u.phone = ph; u.home = String(d.home || '').slice(0, 80);
            if (d.photo !== undefined) u.photo = d.photo || '';
            out = { ok: true };
          } else {
            throw err('bad_request', 'Unknown action.');
          }
          saveDemo(); resolve(out);
        } catch (e) { reject(e.code ? e : err('server', String(e))); }
      }, 150);
    });
  }

  window.PalmaAPI = {
    demo: DEMO,
    clientId: cfg.CLIENT_ID,
    call: function (action, data) { return DEMO ? demoCall(action, data) : realCall(action, data); },
    hasSession: function () {
      if (DEMO) return !!loadDemo().user;
      var t = getToken(); return !!t && !tokenExpired(t);
    },
    setToken: setToken,
    signOut: function () {
      if (DEMO) { loadDemo().user = null; saveDemo(); }
      setToken('');
    },
    demoUsers: function () { return loadDemo().users; },
    demoSignIn: function (email) { loadDemo().user = email; saveDemo(); },
    demoReset: function () { try { localStorage.removeItem(DEMO_KEY); } catch (e) {} demo = null; }
  };
})();
