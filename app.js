/* PALMA STAYS · the app. Plain JavaScript, no build step. All user text goes in with textContent. */
(function () {
  var API = window.PalmaAPI;
  var app = document.getElementById('app');
  var dialog = document.getElementById('dialog');
  var S = { data: null, calStart: null, draft: null };

  // ------------------------------------------------------------ tiny DOM helper
  function h(tag, props) {
    var el = document.createElement(tag);
    props = props || {};
    Object.keys(props).forEach(function (k) {
      var v = props[k];
      if (v == null || v === false) return;
      if (k === 'class') el.className = v;
      else if (k === 'style') el.setAttribute('style', v);
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'checked' || k === 'disabled' || k === 'selected' || k === 'value') el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    });
    for (var i = 2; i < arguments.length; i++) add(el, arguments[i]);
    return el;
  }
  function add(el, c) {
    if (c == null || c === false) return;
    if (Array.isArray(c)) return c.forEach(function (x) { add(el, x); });
    el.appendChild(c.nodeType ? c : document.createTextNode(String(c)));
  }
  function icon(path) {
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('fill', 'none'); svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.6'); svg.setAttribute('stroke-linecap', 'round'); svg.setAttribute('aria-hidden', 'true');
    var p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', path); svg.appendChild(p);
    return svg;
  }
  var ICONS = {
    cal: 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5',
    plus: 'M12 5v14M5 12h14',
    trips: 'M3 11l9-7 9 7M5 10v10h14V10',
    inbox: 'M4 13l3-8h10l3 8v6H4zM4 13h5l1 2h4l1-2h5',
    info: 'M12 8h.01M11 12h1v5h1M12 3a9 9 0 100 18 9 9 0 000-18z'
  };

  function toast(msg, isError) {
    var t = h('div', { class: 'toast' + (isError ? ' error' : ''), role: 'status' }, msg);
    document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, isError ? 6000 : 3200);
  }

  // ------------------------------------------------------------ dates
  function parse(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function iso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function plus(s, n) { var d = parse(s); d.setDate(d.getDate() + n); return iso(d); }
  function diff(a, b) { return Math.round((parse(b) - parse(a)) / 86400000); }
  function pretty(s, withDay) {
    return parse(s).toLocaleDateString('en-US', withDay ? { weekday: 'short', month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric' });
  }
  function range(b) { return pretty(b.start) + ' to ' + pretty(b.end) + ' · ' + diff(b.start, b.end) + (diff(b.start, b.end) === 1 ? ' night' : ' nights'); }
  function today() { return (S.data && S.data.today) || iso(new Date()); }

  // ------------------------------------------------------------ data helpers
  function me() { return S.data.me; }
  function isAdmin() { return me().role === 'admin'; }
  function room(id) { return S.data.rooms.filter(function (r) { return r.id === id; })[0]; }
  function openRooms() { return S.data.rooms.filter(function (r) { return r.active !== false; }); }
  function roomsLabel(ids) {
    if (ids[0] === 'WHOLE') return 'Whole house';
    return ids.map(function (id) { var r = room(id); return r ? r.name : id; }).join(', ');
  }
  function clashes(a, b) {
    if (!(a.start < b.end && b.start < a.end)) return false;
    if (a.rooms[0] === 'WHOLE' || b.rooms[0] === 'WHOLE') return true;
    return a.rooms.some(function (r) { return b.rooms.indexOf(r) >= 0; });
  }
  function live() { return S.data.bookings.filter(function (b) { return b.status === 'approved' || b.status === 'pending'; }); }
  // Cleaning: a family whole house stay holds the day(s) after it for cleaning. Greg and Lori's stays don't.
  function cleanDays() { var n = S.data.settings.cleaningDays; return n == null ? 1 : n; }
  function hasCleaning(b) { return cleanDays() > 0 && !b.noTail && b.rooms[0] === 'WHOLE' && !b.owner; }
  function footprint(b) {
    var f = [b];
    if (hasCleaning(b)) f.push({ start: b.end, end: plus(b.end, cleanDays()), rooms: ['WHOLE'] });
    return f;
  }
  function blocks(a, b) {
    return footprint(a).some(function (x) { return footprint(b).some(function (y) { return clashes(x, y); }); });
  }
  // Approved stays block (cleaning days included); pending ones only flag a plain overlap.
  function conflicts(b, statuses) {
    return S.data.bookings.filter(function (o) {
      if (o.id === b.id || statuses.indexOf(o.status) < 0) return false;
      return o.status === 'approved' ? blocks(b, o) : clashes(b, o);
    });
  }
  function cleaningBlocks() {
    return S.data.bookings.filter(function (b) { return b.status === 'approved' && hasCleaning(b); }).map(function (b) {
      return { id: 'clean-' + b.id, parent: b, start: b.end, end: plus(b.end, cleanDays()), rooms: ['WHOLE'], status: 'cleaning', name: 'Cleaning' };
    });
  }
  function blockNote(probe, o) {
    return clashes(probe, o) ? 'Booked: ' + o.name + ' (' + roomsLabel(o.rooms) + ')' : 'Cleaning day after ' + o.name + '\'s whole house stay';
  }
  function isOwnerStay(b) { return !!b.owner; }
  function initials(name) {
    var pair = /^(\S)\S*\s+and\s+(\S)/i.exec(name);
    if (pair) return (pair[1] + '&' + pair[2]).toUpperCase();
    return name.split(/\s+/).map(function (w) { return w.charAt(0); }).join('').slice(0, 2).toUpperCase();
  }
  function pendingCount() { return S.data.bookings.filter(function (b) { return b.status === 'pending'; }).length; }

  function load() {
    return API.call('bootstrap').then(function (d) { S.data = d; return d; });
  }
  function handleError(e) {
    if (e && (e.code === 'auth' || e.code === 'not_allowed')) {
      API.signOut();
      renderSignIn(e.code === 'not_allowed' ? e.message : 'Your sign in expired. Please sign in again.');
      return;
    }
    toast((e && e.message) || 'Something went wrong.', true);
  }
  function act(action, data, successMsg, inlineErrors) {
    return API.call(action, data).then(function (res) {
      if (successMsg) toast(successMsg);
      return load().then(function () { route(); return res; });
    }).catch(function (e) {
      if (!inlineErrors || (e && (e.code === 'auth' || e.code === 'not_allowed'))) handleError(e);
      throw e;
    });
  }

  // ------------------------------------------------------------ sign in
  function renderSignIn(message) {
    var msg = h('div', { class: 'signin-msg' + (message ? ' error' : ''), role: 'status' }, message || '');
    var slot = h('div', { style: 'min-height:44px;display:flex;justify-content:center;width:100%' });
    app.replaceChildren(h('div', { class: 'signin' },
      h('div', { class: 'signin-card' },
        h('img', { src: 'palm.svg', alt: '' }),
        h('div', null, h('div', { class: 'wordmark' }, 'PALMA'), h('div', { class: 'rule' }), h('div', { class: 'tagline' }, 'SIEMPRE BUENA ONDA')),
        h('p', { class: 'welcome' }, 'Welcome home.', h('br'), 'Shoes off, sun on.'),
        slot, msg,
        h('p', { class: 'small', style: 'margin:0;color:#3a3a3a' }, 'Only Moll family Google accounts can sign in.'))));

    if (API.demo) {
      slot.style.flexDirection = 'column'; slot.style.gap = '8px';
      add(slot, h('div', { class: 'label', style: 'color:#1C1C1C' }, 'Demo · sign in as'));
      API.demoUsers().forEach(function (u) {
        add(slot, h('button', { class: 'btn' + (u.role === 'admin' ? ' dark' : ''), style: 'width:100%', type: 'button',
          onClick: function () { API.demoSignIn(u.email); start(); } }, u.name + (u.role === 'admin' ? ' (approver)' : '')));
      });
      return;
    }
    whenGoogleReady(function () {
      google.accounts.id.initialize({
        client_id: API.clientId,
        callback: function (resp) { API.setToken(resp.credential); start(); },
        auto_select: true,
        ux_mode: 'popup'
      });
      google.accounts.id.renderButton(slot, { theme: 'outline', size: 'large', shape: 'pill', text: 'signin_with', width: 300 });
      if (!message) google.accounts.id.prompt();
    });
  }
  function whenGoogleReady(fn) {
    if (window.google && google.accounts && google.accounts.id) return fn();
    var s = document.querySelector('script[data-gis]');
    if (!s) {
      s = h('script', { src: 'https://accounts.google.com/gsi/client', async: true, 'data-gis': '1' });
      document.head.appendChild(s);
    }
    s.addEventListener('load', fn);
  }

  // ------------------------------------------------------------ shell
  var TABS = [
    { id: 'calendar', label: 'Calendar', icon: 'cal' },
    { id: 'request', label: 'Request', icon: 'plus' },
    { id: 'trips', label: 'My trips', icon: 'trips' },
    { id: 'requests', label: 'Requests', icon: 'inbox', admin: true },
    { id: 'info', label: 'House info', icon: 'info' }
  ];
  function shell(view, content) {
    var nav = h('nav', { class: 'nav', 'aria-label': 'Main' });
    TABS.forEach(function (t) {
      if (t.admin && !isAdmin()) return;
      var count = t.id === 'requests' ? pendingCount() : 0;
      add(nav, h('a', { href: '#/' + t.id, class: view === t.id ? 'active' : '', 'aria-current': view === t.id ? 'page' : null },
        icon(ICONS[t.icon]), t.label, count ? h('span', { class: 'badge', 'aria-label': count + ' waiting' }, count) : null));
    });
    var menu = h('a', { class: 'avatar' + (isAdmin() ? ' admin' : '') + (view === 'profile' ? ' current' : ''), href: '#/profile',
      'aria-label': 'Your profile and notifications', 'aria-current': view === 'profile' ? 'page' : null }, avatarInner(me(), 34));
    var bar = API.demo ? h('div', { class: 'demo-bar' }, 'Demo mode with sample data. Nothing is saved to Google. ',
      h('button', { type: 'button', onClick: function () { API.demoReset(); API.signOut(); start(); } }, 'Reset demo')) : null;
    app.replaceChildren(bar || '',
      h('header', { class: 'top' }, h('div', { class: 'top-inner' },
        h('a', { href: '#/calendar', class: 'brand', 'aria-label': 'Palma home' }, h('img', { src: 'palm.svg', alt: '' }), h('span', null, 'PALMA')),
        nav, h('div', { class: 'me' }, menu))),
      h('main', null, content));
    window.scrollTo(0, 0);
  }

  function avatarInner(person, size) {
    if (person.photo) return h('img', { src: person.photo, alt: '', width: size, height: size, style: 'width:100%;height:100%;object-fit:cover;border-radius:50%' });
    return initials(person.name);
  }
  function signOut() {
    API.signOut();
    if (!API.demo && window.google && google.accounts) google.accounts.id.disableAutoSelect();
    renderSignIn();
  }
  function openDialog(content, wide) {
    dialog.classList.toggle('wide', !!wide);
    dialog.replaceChildren(content);
    if (!dialog.open) dialog.showModal();
  }
  function closeDialog() { if (dialog.open) dialog.close(); dialog.classList.remove('wide'); }

  // ------------------------------------------------------------ calendar
  var DAYS = 28;
  // One timeline used by the calendar (drag to request) and the parents' Requests page (tap a bar to decide).
  function timeline(start, opts) {
    opts = opts || {};
    var end = plus(start, DAYS);
    var minDay = isAdmin() ? today() : addDaysSafe(today(), S.data.settings.minNoticeDays || 0);
    var rows = [{ id: 'WHOLE', name: 'Whole house', sub: 'Every room' }].concat(openRooms().map(function (r) {
      return { id: r.id, name: r.name, sub: r.beds };
    }));
    var head = h('div', { class: 'tl-row tl-head' }, h('div', { class: 'tl-label' }, parse(start).toLocaleDateString('en-US', { month: 'long' }).toUpperCase()));
    var headTrack = h('div', { class: 'tl-track', style: 'cursor:default' });
    for (var i = 0; i < DAYS; i++) {
      var d = plus(start, i), wd = parse(d).getDay();
      add(headTrack, h('div', { class: 'tl-day' + (wd === 0 || wd === 6 ? ' weekend' : '') + (d === today() ? ' today' : '') },
        'SMTWTFS'.charAt(wd), h('b', null, parse(d).getDate())));
    }
    add(head, headTrack);
    var grid = h('div', { class: 'timeline' + (opts.select ? ' selectable' : ''), role: 'region', 'aria-label': 'House calendar by room' }, head);
    var cleaning = cleaningBlocks();

    rows.forEach(function (row) {
      var blockedCache = {};
      function blockedBy(d) {        // the approved stay that blocks this night for this row, if any
        if (!(d in blockedCache)) {
          var probe = { id: '', start: d, end: plus(d, 1), rooms: [row.id], noTail: true };
          var hit = conflicts(probe, ['approved'])[0];
          blockedCache[d] = hit ? { b: hit, note: blockNote(probe, hit) } : null;
        }
        return blockedCache[d];
      }
      var track = h('div', { class: 'tl-track' });
      for (var i = 0; i < DAYS; i++) {
        var d = plus(start, i), wd = parse(d).getDay();
        add(track, h('div', { class: 'tl-day' + (d < today() ? ' past' : '') + (wd === 0 || wd === 6 ? ' weekend' : '') + (d === today() ? ' today' : '')
          + (d >= today() && blockedBy(d) ? ' blocked' : '') }));
      }
      var lanes = [];
      var items = live().concat(cleaning).filter(function (b) {
        if (b.end <= start || b.start >= end) return false;
        if (row.id === 'WHOLE') return b.rooms[0] === 'WHOLE';
        return b.rooms.indexOf(row.id) >= 0 || (b.rooms[0] === 'WHOLE' && b.status !== 'pending');
      }).sort(function (a, c) { return a.start < c.start ? -1 : 1; });
      items.forEach(function (b) {
        var lane = 0;
        while (lanes[lane] && lanes[lane] > b.start) lane++;
        lanes[lane] = b.end;
        var from = Math.max(0, diff(start, b.start)), to = Math.min(DAYS, diff(start, b.end));
        var ghost = row.id !== 'WHOLE' && b.rooms[0] === 'WHOLE';
        var isClean = b.status === 'cleaning';
        var cls = 'bar ' + (isClean ? 'cleaning' : b.status === 'pending' ? 'pending' : isOwnerStay(b) ? 'owner' : 'approved')
          + (b.mine ? ' mine' : '') + (ghost ? ' ghost' : '') + (opts.focus && opts.focus === b.id ? ' focus' : '')
          + (opts.dimApproved && b.status !== 'pending' ? ' dim' : '');
        var label = isClean ? 'Cleaning' : (b.status === 'pending' ? 'Pending · ' : '') + b.name + (b.who && b.who !== b.name ? ' · ' + b.who : '');
        add(track, h('button', { type: 'button', class: cls,
          style: 'top:' + (8 + lane * 36) + 'px;left:calc(var(--col) * ' + from + ' + 3px);width:calc(var(--col) * ' + (to - from) + ' - 6px)',
          title: isClean ? 'Held for cleaning after ' + b.parent.name + '\'s whole house stay' : null,
          'aria-label': isClean ? 'Cleaning day after ' + b.parent.name + '\'s stay' : b.name + ', ' + roomsLabel(b.rooms) + ', ' + range(b) + ', ' + b.status,
          onClick: function (e) {
            e.stopPropagation();
            if (isClean) { toast('Held for cleaning after ' + b.parent.name + '\'s whole house stay.'); return; }
            (opts.onBar || bookingDialog)(b);
          } }, label));
      });
      if (lanes.length > 1) Array.prototype.forEach.call(track.children, function (c) {
        if (c.classList.contains('tl-day')) c.style.minHeight = (16 + lanes.length * 36) + 'px';
      });

      if (opts.select) {
        // Mouse: press and drag across the nights you want. Touch: tap your first night, then your last.
        var sel = h('div', { class: 'tl-sel hidden', 'aria-hidden': 'true' });
        add(track, sel);
        var anchor = null, cur = null, dragging = false, ptype = 'mouse';
        function idxAt(e) {
          var rect = track.getBoundingClientRect();
          return Math.max(0, Math.min(DAYS - 1, Math.floor((e.clientX - rect.left) / (rect.width / DAYS))));
        }
        function bad(i) { var d = plus(start, i); return d < minDay ? 'past' : blockedBy(d); }
        function reach(a, c) {            // walk from the anchor toward c, stopping before a blocked night
          var step = c >= a ? 1 : -1, last = a;
          for (var i = a + step; step > 0 ? i <= c : i >= c; i += step) { if (bad(i)) break; last = i; }
          return last;
        }
        function paint() {
          if (anchor == null) { sel.classList.add('hidden'); return; }
          var lo = Math.min(anchor, cur), hi = Math.max(anchor, cur), n = hi - lo + 1;
          sel.classList.remove('hidden');
          sel.style.left = 'calc(var(--col) * ' + lo + ' + 2px)';
          sel.style.width = 'calc(var(--col) * ' + n + ' - 4px)';
          sel.textContent = (ptype !== 'mouse' && !dragging && anchor === cur && S.tapSel) ? 'Tap last night' : n + (n === 1 ? ' night' : ' nights');
        }
        function begin(i) {
          var why = bad(i);
          if (why) { toast(why === 'past' ? 'Pick a day from ' + pretty(minDay) + ' on.' : why.note + '.'); return false; }
          anchor = cur = i; paint(); return true;
        }
        function finish() {
          var lo = Math.min(anchor, cur), hi = Math.max(anchor, cur);
          var st0 = plus(start, lo), en = plus(start, hi + 1);
          if (row.id === 'WHOLE' && !isAdmin() && cleanDays()) {
            // the night after you leave is held for cleaning, so it has to be open too
            while (en > st0 && cleanDays() && conflicts({ id: '', start: en, end: plus(en, cleanDays()), rooms: ['WHOLE'], noTail: true }, ['approved']).length) en = plus(en, -1);
            if (en <= st0) { toast('The whole house needs a cleaning day before the next stay. Pick earlier nights.'); anchor = null; paint(); return; }
          }
          S.tapSel = null;
          S.draft = { start: st0, end: en, rooms: [row.id] };
          location.hash = '#/request';
        }
        track.addEventListener('pointerdown', function (e) {
          ptype = e.pointerType || 'mouse';
          if (ptype !== 'mouse' || e.button !== 0 || e.target.closest('.bar')) return;
          e.preventDefault();
          if (begin(idxAt(e))) { dragging = true; try { track.setPointerCapture(e.pointerId); } catch (x) {} }
        });
        track.addEventListener('pointermove', function (e) {
          if (!dragging) return;
          var c = reach(anchor, idxAt(e));
          if (c !== cur) { cur = c; paint(); }
        });
        track.addEventListener('pointerup', function () { if (dragging) { dragging = false; finish(); } });
        track.addEventListener('click', function (e) {
          if (ptype === 'mouse' || e.target.closest('.bar')) return;
          var i = idxAt(e);
          if (S.tapSel && S.tapSel.row === row.id && S.tapSel.start === start) {
            cur = reach(anchor, i); paint(); finish();
          } else {
            if (S.tapSel && S.tapSel.clear) S.tapSel.clear();
            if (begin(i)) {
              S.tapSel = { row: row.id, start: start, clear: function () { anchor = null; paint(); } };
              paint();
            }
          }
        });
      }
      add(grid, h('div', { class: 'tl-row' + (row.id === 'WHOLE' ? ' whole' : '') }, h('div', { class: 'tl-label' }, row.name, h('small', null, row.sub)), track));
    });
    return grid;
  }

  function weekStart(d) { return plus(d, -((parse(d).getDay() + 6) % 7)); }

  function calendarView() {
    if (!S.calStart) S.calStart = weekStart(today());
    var start = S.calStart, end = plus(start, DAYS);
    S.tapSel = null;
    shell('calendar', h('div', null,
      h('div', { class: 'page-head' },
        h('div', null, h('div', { class: 'label' }, 'House calendar'), h('h1', null, 'Hola, ' + (/ and /.test(me().name) ? me().name : me().name.split(' ')[0]) + '.')),
        h('div', { class: 'cal-controls' },
          h('button', { class: 'btn small', type: 'button', 'aria-label': 'Earlier', onClick: function () { S.calStart = plus(S.calStart, -14); route(); } }, '‹'),
          h('button', { class: 'btn small', type: 'button', onClick: function () { S.calStart = null; route(); } }, 'Today'),
          h('button', { class: 'btn small', type: 'button', 'aria-label': 'Later', onClick: function () { S.calStart = plus(S.calStart, 14); route(); } }, '›'),
          h('a', { class: 'btn small dark', href: '#/request', onClick: function () { S.draft = null; } }, 'Request dates'))),
      h('div', { class: 'legend', style: 'margin-bottom:12px' },
        h('span', null, h('i', { class: 'sw approved' }), 'Booked'),
        h('span', null, h('i', { class: 'sw pending' }), 'Pending'),
        h('span', null, h('i', { class: 'sw owner' }), 'Greg and Lori'),
        h('span', null, h('i', { class: 'sw cleaning' }), 'Cleaning'),
        h('span', { class: 'muted' }, pretty(start) + ' to ' + pretty(plus(end, -1)))),
      timeline(start, { select: true }),
      h('p', { class: 'small muted', style: 'margin-top:10px' },
        'Drag across open nights on a row to request them. On a phone, tap your first night, then your last. Striped nights are taken.')));
  }

  function bookingDialog(b) {
    var canCancel = (b.mine || isAdmin()) && b.end >= today();
    openDialog(h('div', { class: 'stack' },
      h('div', null, h('span', { class: 'chip ' + b.status }, b.status === 'approved' ? 'Booked' : b.status)),
      h('h2', null, b.name),
      h('div', { class: 'facts' },
        h('div', null, h('span', { class: 'label' }, 'Dates'), range(b)),
        h('div', null, h('span', { class: 'label' }, 'Where'), roomsLabel(b.rooms)),
        h('div', null, h('span', { class: 'label' }, 'Guests'), String(b.guests) + (b.who ? ' · ' + b.who : '')),
        extrasLabel(b.extras) ? h('div', null, h('span', { class: 'label' }, 'Extras'), extrasLabel(b.extras)) : null),
      b.note ? h('div', { class: 'quote' }, '"' + b.note + '"') : null,
      b.adminNote ? h('div', { class: 'ok' }, 'Greg and Lori: ' + b.adminNote) : null,
      h('div', { class: 'btn-row' },
        isAdmin() ? h('a', { class: 'btn small dark', href: '#/requests/' + b.id, onClick: closeDialog }, 'Review or change') : null,
        canCancel && !isAdmin() ? h('button', { class: 'btn small', type: 'button', onClick: function () { closeDialog(); cancelStay(b); } }, 'Cancel this stay') : null,
        h('button', { class: 'btn small ghost', type: 'button', onClick: closeDialog }, 'Close'))));
  }

  function cancelStay(b) {
    openDialog(h('div', { class: 'stack' },
      h('h2', null, 'Cancel this stay?'),
      h('div', null, roomsLabel(b.rooms) + ', ' + range(b)),
      h('div', { class: 'btn-row' },
        h('button', { class: 'btn dark', type: 'button', onClick: function () { closeDialog(); act('cancel', { id: b.id }, 'Cancelled.'); } }, 'Yes, cancel'),
        h('button', { class: 'btn ghost', type: 'button', onClick: closeDialog }, 'Keep it'))));
  }

  // ------------------------------------------------------------ house map (clean schematic of the current layout)
  // Rooms are drawn by their id on the Rooms tab, so renaming a room never breaks the map.
  // Rooms switched off (like the unbuilt casita addition) are left off the map entirely.
  var MAP_AREAS = [
    { label: 'Patio', x: 200, y: 0, w: 360, h: 44, open: true },
    { label: 'Kitchen', x: 60, y: 56, w: 130, h: 174 },
    { label: 'Family room', x: 200, y: 100, w: 170, h: 220 },
    { label: 'Dining', x: 20, y: 240, w: 170, h: 110 },
    { label: 'Living', x: 20, y: 360, w: 170, h: 150 },
    { label: 'Entry', x: 200, y: 330, w: 60, h: 180 },
    { label: 'Bath', x: 270, y: 470, w: 60, h: 120 },
    { label: 'Laundry', x: 340, y: 470, w: 70, h: 120 },
    { label: 'Courtyard', x: 60, y: 522, w: 200, h: 156, open: true },
    { label: 'Garage', pts: '270,600 410,600 410,660 560,660 560,990 420,990 270,840', cx: 440, cy: 820 },
    { label: 'Bath', x: 20, y: 870, w: 130, h: 60 }
  ];
  var MAP_ROOMS = {
    primary: { x: 380, y: 56, w: 180, h: 404 },
    gs2: { x: 270, y: 330, w: 100, h: 130 },
    gs3: { x: 420, y: 470, w: 140, h: 180 },
    casA: { x: 20, y: 690, w: 170, h: 170 },
    casB: { x: 20, y: 940, w: 170, h: 150 }
  };
  var MAP_STYLE = {
    on: { fill: '#1C1C1C', stroke: '#1C1C1C', text: '#FFFFFF', note: 'selected' },
    open: { fill: '#EDF3F3', stroke: '#7EA6A8', text: '#1C1C1C', note: 'open' },
    asked: { fill: '#FFFFFF', stroke: '#D9774B', text: '#A04D27', note: 'also requested', dash: '6 4' },
    taken: { fill: '#FBEDE6', stroke: '#D9774B', text: '#A04D27', note: 'taken' },
    owner: { fill: '#DFD3C3', stroke: '#C9BCA9', text: '#1C1C1C', note: 'Greg and Lori' }
  };
  function svg(tag, attrs) {
    var el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2).toLowerCase(), attrs[k]);
      else if (attrs[k] != null) el.setAttribute(k, attrs[k]);
    });
    for (var i = 2; i < arguments.length; i++) {
      var c = arguments[i];
      if (c == null) continue;
      el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    }
    return el;
  }
  function shapeOf(s, attrs) {
    return s.pts ? svg('polygon', Object.assign({ points: s.pts, 'stroke-linejoin': 'round' }, attrs))
                 : svg('rect', Object.assign({ x: s.x, y: s.y, width: s.w, height: s.h, rx: 8 }, attrs));
  }
  function centerOf(s) { return s.pts ? { x: s.cx, y: s.cy } : { x: s.x + s.w / 2, y: s.y + s.h / 2 }; }

  function houseMap(statusOf, onPick) {
    var showAddition = S.data.rooms.some(function (r) { return r.id === 'casB' && r.active !== false; });
    var bottom = showAddition ? 1100 : 1000;
    var map = svg('svg', { viewBox: '0 -8 580 ' + (bottom + 40), class: 'house-map', role: 'group',
                           'aria-label': 'House map. Rooms you can book are buttons.' });
    MAP_AREAS.forEach(function (a) {
      add(map, shapeOf(a, { fill: a.open ? 'none' : '#F7F3EC', stroke: a.open ? '#D8CDBC' : 'none', 'stroke-width': 1.5,
                            'stroke-dasharray': a.open ? '5 5' : null }));
      var c = centerOf(a);
      add(map, svg('text', { x: c.x, y: c.y + 4, 'text-anchor': 'middle', 'font-size': 10.5, fill: '#8C8478',
                             'font-family': 'Montserrat, sans-serif', 'font-weight': 500, 'letter-spacing': '1.6' }, a.label.toUpperCase()));
    });
    Object.keys(MAP_ROOMS).forEach(function (id) {
      var r = room(id);
      if (!r || r.active === false) return;
      var st = statusOf(r), s = MAP_ROOMS[id], c = centerOf(s), look = MAP_STYLE[st];
      var clickable = st === 'open' || st === 'asked' || st === 'on';
      var g = svg('g', { class: 'map-room' + (clickable ? ' clickable' : ''), role: clickable ? 'button' : 'img', tabindex: clickable ? '0' : null,
        'aria-pressed': clickable ? String(st === 'on') : null, 'aria-label': r.name + ', ' + look.note,
        onClick: clickable ? function () { onPick(id); } : null,
        onKeydown: clickable ? function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(id); } } : null });
      add(g, shapeOf(s, { fill: look.fill, stroke: look.stroke, 'stroke-width': 2, 'stroke-dasharray': look.dash || null }));
      add(g, svg('text', { x: c.x, y: c.y + 6, 'text-anchor': 'middle', 'font-size': r.name.length > 11 ? 15 : 17, 'font-weight': 600,
                           fill: look.text, 'font-family': 'Montserrat, sans-serif' }, r.name));
      add(map, g);
    });
    add(map, svg('text', { x: 290, y: bottom + 26, 'text-anchor': 'middle', 'font-size': 10, fill: '#8C8478',
                           'font-family': 'Montserrat, sans-serif', 'letter-spacing': '3' }, 'FRONT  ·  STREET'));
    return map;
  }
  function mapLegend() {
    var items = [['on', 'Selected'], ['open', 'Open'], ['taken', 'Taken'], ['asked', 'Also requested']];
    if (!isAdmin() && S.data.rooms.some(function (r) { return r.active !== false && !r.bookable; })) items.push(['owner', 'Greg and Lori only']);
    return h('div', { class: 'legend map-legend' }, items.map(function (it) {
      var st = MAP_STYLE[it[0]];
      return h('span', null, h('i', { class: 'sw', style: 'background:' + st.fill + ';border:1.5px ' + (st.dash ? 'dashed ' : 'solid ') + st.stroke }), it[1]);
    }));
  }

  // ------------------------------------------------------------ date range picker (two month calendar, Google Flights style)
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function longDate(s) { return parse(s).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }); }
  function firstOfMonth(s) { return s.slice(0, 8) + '01'; }
  function addMonths(s, n) { var d = parse(s); d.setDate(1); d.setMonth(d.getMonth() + n); return iso(d); }

  function dateRangeField(st, onChange, selfId) {
    var btn = h('button', { type: 'button', class: 'date-field', onClick: open });
    function label() {
      btn.replaceChildren(
        h('span', { class: 'date-half' }, icon(ICONS.cal), h('span', null, h('span', { class: 'date-cap' }, 'Arrive'), st.start ? longDate(st.start) : 'Add date')),
        h('span', { class: 'date-half' }, h('span', null, h('span', { class: 'date-cap' }, 'Leave'), st.end ? longDate(st.end) : 'Add date')));
      btn.setAttribute('aria-label', 'Dates: ' + (st.start && st.end ? longDate(st.start) + ' to ' + longDate(st.end) : 'not picked yet') + '. Change dates');
    }
    function open() {
      var minDate = isAdmin() ? null : addDaysSafe(today(), S.data.settings.minNoticeDays || 0);
      var maxN = isAdmin() ? 120 : (S.data.settings.maxNights || 14);
      var t = { start: st.start, end: st.end, view: firstOfMonth(st.start || today()) };
      var wrap = h('div', { class: 'dp' });
      function valid(d) { return d >= today() && (!minDate || d >= minDate); }
      // Airbnb style: a night is booked when a booked stay covers it for the rooms being asked for
      // (any room at all when it's the whole house). You can still leave on the day someone arrives.
      var rooms = (st.rooms || []).slice();
      // a family whole house stay also needs the night(s) after it free for cleaning
      var tail = rooms[0] === 'WHOLE' && !st.owner ? cleanDays() : 0;
      var bookedCache = {};
      function booked(d) {
        if (!rooms.length) return null;
        if (!(d in bookedCache)) {
          var probe = { id: selfId || '', start: d, end: plus(d, 1), rooms: rooms, noTail: true };
          var hit = conflicts(probe, ['approved']);
          bookedCache[d] = hit.length ? { name: hit[0].name, rooms: hit[0].rooms, note: blockNote(probe, hit[0]) } : null;
        }
        return bookedCache[d];
      }
      function lastLeave(start) {           // latest leave date before running into a booked night (or its cleaning day)
        var cap = plus(start, maxN);
        for (var d = start; d < plus(cap, tail); d = plus(d, 1)) {
          if (booked(d)) { var e = plus(d, -tail), lim = e < cap ? e : cap; return lim > start ? lim : start; }
        }
        return cap;
      }
      function canLeave(d) { return t.start && d > t.start && d <= lastLeave(t.start); }
      function pick(d) {
        if (t.start && !t.end && canLeave(d)) { t.end = d; }
        else if (!booked(d)) { t.start = d; t.end = ''; }
        draw();
      }
      function shift(which, n) {
        if (which === 'start' && t.start) {
          var ns = plus(t.start, n);
          if (!valid(ns) || booked(ns)) return;
          if (t.end && (t.end <= ns || t.end > lastLeave(ns))) return;
          t.start = ns;
        }
        if (which === 'end' && t.end) {
          var ne = plus(t.end, n);
          if (ne <= t.start || ne > lastLeave(t.start)) return;
          t.end = ne;
        }
        draw();
      }
      function month(first) {
        var d0 = parse(first), lead = d0.getDay(), days = new Date(d0.getFullYear(), d0.getMonth() + 1, 0).getDate();
        var grid = h('div', { class: 'dp-grid', role: 'grid' });
        'SMTWTFS'.split('').forEach(function (c) { add(grid, h('div', { class: 'dp-dow', 'aria-hidden': 'true' }, c)); });
        for (var i = 0; i < lead; i++) add(grid, h('div'));
        for (var n = 1; n <= days; n++) {
          var d = first.slice(0, 8) + String(n).padStart(2, '0');
          var isStart = d === t.start, isEnd = d === t.end;
          var inRange = t.start && t.end && d > t.start && d < t.end;
          var picking = t.start && !t.end;
          var leaveOk = picking && canLeave(d);
          var tooLong = picking && d > t.start && !leaveOk;
          var b = booked(d);
          var crossed = b && !leaveOk && !isEnd;
          var disabled = !valid(d) || tooLong || (b && !leaveOk);
          var cls = 'dp-cell' + (inRange ? ' in' : '') + (isStart && t.end ? ' from' : '') + (isEnd ? ' to' : '');
          add(grid, h('div', { class: cls },
            h('button', { type: 'button', class: 'dp-day' + (isStart ? ' start' : '') + (isEnd ? ' end' : '') + (d === today() ? ' today' : '') + (crossed && valid(d) ? ' booked' : '') + (d < today() ? ' past' : ''),
              disabled: disabled, 'aria-pressed': isStart || isEnd ? 'true' : 'false',
              title: crossed && valid(d) ? b.note : (b && leaveOk ? 'Leave only: someone arrives this day' : null),
              'aria-label': longDate(d) + (isStart ? ', arrive' : isEnd ? ', leave' : '') + (crossed && valid(d) ? ', booked' : '') + (d < today() ? ', past' : ''),
              onClick: (function (dd) { return function () { pick(dd); }; })(d) }, String(n))));
        }
        var p = parse(first);
        return h('div', { class: 'dp-month' }, h('div', { class: 'dp-title' }, MONTHS[p.getMonth()] + ' ' + p.getFullYear()), grid);
      }
      function box(which, title, value) {
        var active = which === 'start' ? (!t.start || t.end) : (t.start && !t.end);
        return h('div', { class: 'dp-box' + (active ? ' active' : '') },
          h('span', null, h('span', { class: 'date-cap' }, title), value ? longDate(value) : 'Add date'),
          h('span', { class: 'dp-arrows' },
            h('button', { type: 'button', 'aria-label': title + ' one day earlier', disabled: !value, onClick: function () { shift(which, -1); } }, '‹'),
            h('button', { type: 'button', 'aria-label': title + ' one day later', disabled: !value, onClick: function () { shift(which, 1); } }, '›')));
      }
      function draw() {
        var canBack = !minDate || addMonths(t.view, 0) > firstOfMonth(minDate);
        wrap.replaceChildren(
          h('div', { class: 'dp-head' },
            h('button', { type: 'button', class: 'btn ghost small', onClick: function () { t.start = ''; t.end = ''; draw(); } }, 'Reset'),
            h('div', { class: 'dp-boxes' }, box('start', 'Arrive', t.start), box('end', 'Leave', t.end))),
          h('div', { class: 'dp-body' },
            h('button', { type: 'button', class: 'dp-nav', 'aria-label': 'Earlier months', disabled: !canBack, onClick: function () { t.view = addMonths(t.view, -1); draw(); } }, '‹'),
            h('div', { class: 'dp-months' }, month(t.view), month(addMonths(t.view, 1))),
            h('button', { type: 'button', class: 'dp-nav', 'aria-label': 'Later months', onClick: function () { t.view = addMonths(t.view, 1); draw(); } }, '›')),
          h('div', { class: 'dp-foot' },
            h('span', { class: 'small muted' }, t.start && t.end ? diff(t.start, t.end) + (diff(t.start, t.end) === 1 ? ' night' : ' nights') + ' · check in ' + S.data.settings.checkIn + ', check out ' + S.data.settings.checkOut
              : t.start ? 'Now pick your leave date'
              : !rooms.length ? 'Pick the whole house or rooms first to see booked days'
              : (rooms[0] === 'WHOLE' ? 'Crossed out days have a room booked, so the whole house is not open' + (tail ? '. Whole house stays need a cleaning day before the next guests.' : '') : 'Crossed out days are booked for the rooms you picked')),
            h('button', { type: 'button', class: 'btn dark small', disabled: !(t.start && t.end), onClick: function () {
              st.start = t.start; st.end = t.end; closeDialog(); label(); onChange();
            } }, 'Done')));
      }
      draw();
      openDialog(wrap, true);
    }
    label();
    return btn;
  }
  function addDaysSafe(s, n) { return plus(s, Number(n) || 0); }

  // ------------------------------------------------------------ room picker (shared by request and edit)
  function roomPicker(state, selfId, onChange) {
    var wrap = h('div', { class: 'stack' });
    function draw() {
      var whole = state.rooms[0] === 'WHOLE';
      var probe = function (ids) { return { id: selfId || '', start: state.start, end: state.end, rooms: ids, owner: !!state.owner }; };
      var datesOk = state.start && state.end && state.end > state.start;
      var wholeTaken = datesOk && conflicts(probe(['WHOLE']), ['approved']).length > 0;
      var seg = h('div', { class: 'segmented', role: 'group', 'aria-label': 'Where' },
        h('button', { type: 'button', class: whole ? 'on' : '', 'aria-pressed': whole ? 'true' : 'false',
          onClick: function () { state.rooms = ['WHOLE']; draw(); onChange(); } }, 'Whole house'),
        h('button', { type: 'button', class: whole ? '' : 'on', 'aria-pressed': whole ? 'false' : 'true',
          onClick: function () { if (whole) state.rooms = []; draw(); onChange(); } }, 'Pick rooms'));
      var list = h('div', { class: 'rooms' });
      if (whole) {
        var w = datesOk ? conflicts(probe(['WHOLE']), ['approved', 'pending']) : [];
        add(list, w.length ? h('div', { class: wholeTaken ? 'warn' : 'warn' },
          (wholeTaken ? 'Not open: ' : 'Also requested by ') + w.map(function (b) { return wholeTaken ? blockNote(probe(['WHOLE']), b) : b.name + ' (' + roomsLabel(b.rooms) + ')'; }).join(', '))
          : datesOk ? h('div', { class: 'ok' }, 'The whole house is open these dates.') : null);
      } else {
        openRooms().forEach(function (r) {
          if (!r.bookable && !isAdmin()) return;
          var taken = datesOk ? conflicts(probe([r.id]), ['approved']) : [];
          var asked = datesOk ? conflicts(probe([r.id]), ['pending']) : [];
          var on = state.rooms.indexOf(r.id) >= 0;
          var status = taken.length ? h('span', { class: 'room-status', style: 'color:var(--terra-ink)' }, 'Taken · ' + taken[0].name)
            : asked.length ? h('span', { class: 'room-status', style: 'color:var(--terra-ink)' }, 'Also requested')
            : datesOk ? h('span', { class: 'room-status', style: 'color:var(--blue-ink)' }, 'Open') : null;
          var cb = h('input', { type: 'checkbox', checked: on && !taken.length, disabled: !!taken.length,
            onChange: function () {
              var i = state.rooms.indexOf(r.id);
              if (cb.checked && i < 0) state.rooms.push(r.id);
              if (!cb.checked && i >= 0) state.rooms.splice(i, 1);
              draw(); onChange();
            } });
          if (taken.length && on) state.rooms.splice(state.rooms.indexOf(r.id), 1);
          add(list, h('label', { class: 'room' + (on && !taken.length ? ' on' : '') + (taken.length ? ' taken' : '') },
            h('span', { style: 'display:flex;gap:12px;align-items:center' }, cb,
              h('span', null, h('b', null, r.name), h('br'), h('span', { class: 'small muted' }, r.beds + ' · sleeps ' + r.sleeps + (r.bookable ? '' : ' · Greg and Lori\'s')))),
            status));
        });
      }
      var mapEl = houseMap(function (r) {
        if (r.active === false) return 'soon';
        if (!r.bookable && !isAdmin()) return 'owner';
        if (datesOk && conflicts(probe([r.id]), ['approved']).length) return 'taken';
        if (whole || state.rooms.indexOf(r.id) >= 0) return 'on';
        if (datesOk && conflicts(probe([r.id]), ['pending']).length) return 'asked';
        return 'open';
      }, function (id) {
        if (whole) state.rooms = [id];
        else {
          var i = state.rooms.indexOf(id);
          if (i >= 0) state.rooms.splice(i, 1); else state.rooms.push(id);
        }
        draw(); onChange();
      });
      if (whole) { wrap.replaceChildren(h('div', { class: 'field' }, h('span', null, 'Where'), seg), list); return; }
      var fig = h('figure', { class: 'map-fig' }, mapEl, mapLegend(),
        h('figcaption', { class: 'small muted' }, datesOk ? 'Tap a room on the map or in the list.' : 'Pick your dates to see what is open.'));
      wrap.replaceChildren(h('div', { class: 'field' }, h('span', null, 'Where'), seg), h('div', { class: 'picker-grid' }, fig, list));
    }
    draw();
    wrap.redraw = draw;
    return wrap;
  }

  // ------------------------------------------------------------ request form
  // ------------------------------------------------------------ extras (air mattress, crib, ...)
  function extrasList() { return (S.data.extras || []).filter(function (x) { return x.active !== false; }); }
  function extrasLabel(obj) {
    return Object.keys(obj || {}).filter(function (id) { return obj[id] > 0; }).map(function (id) {
      var item = extrasList().filter(function (x) { return x.id === id; })[0];
      return (item ? item.name : id) + (obj[id] > 1 ? ' ×' + obj[id] : '');
    }).join(', ');
  }
  // How many of an item approved stays already have on any night of this stay
  function extrasTaken(id, start, end, selfId) {
    if (!start || !end) return 0;
    return S.data.bookings.reduce(function (n, o) {
      return n + (o.id !== selfId && o.status === 'approved' && o.start < end && start < o.end ? ((o.extras || {})[id] || 0) : 0);
    }, 0);
  }
  function extrasPicker(st, selfId) {
    st.extras = st.extras || {};
    var box = h('div', { class: 'field' });
    function draw() {
      box.replaceChildren(h('span', null, 'Extras'));
      var list = h('div', { class: 'extras' });
      extrasList().forEach(function (item) {
        var left = Math.max(0, item.qty - extrasTaken(item.id, st.start, st.end, selfId));
        var n = Math.min(st.extras[item.id] || 0, left);
        if (n) st.extras[item.id] = n; else delete st.extras[item.id];
        function set(v) { v = Math.max(0, Math.min(left, v)); if (v) st.extras[item.id] = v; else delete st.extras[item.id]; draw(); }
        add(list, h('div', { class: 'extra' + (n ? ' on' : '') },
          h('div', null, h('b', null, item.name),
            h('div', { class: 'small muted' }, [item.note, left === 0 ? 'All spoken for on these dates' : st.start && left < item.qty ? left + ' of ' + item.qty + ' left for these dates' : item.qty > 1 ? item.qty + ' at the house' : ''].filter(Boolean).join(' · '))),
          h('div', { class: 'stepper' },
            h('button', { type: 'button', 'aria-label': 'Fewer ' + item.name, disabled: n === 0, onClick: function () { set(n - 1); } }, '−'),
            h('span', { 'aria-live': 'polite' }, String(n)),
            h('button', { type: 'button', 'aria-label': 'More ' + item.name, disabled: n >= left, onClick: function () { set(n + 1); } }, '+'))));
      });
      add(box, list);
    }
    draw();
    box.redraw = draw;
    return extrasList().length ? box : h('div', { class: 'hidden' });
  }

  // ------------------------------------------------------------ checklists (opening and closing the house)
  function checklistDialog(list) {
    var key = 'palma_check_' + list.name;
    var done = [];
    try { done = JSON.parse(localStorage.getItem(key) || '[]'); } catch (e) { done = []; }
    function save() { try { localStorage.setItem(key, JSON.stringify(done)); } catch (e) {} }
    var body = h('div', { class: 'stack' });
    function draw() {
      var count = list.steps.filter(function (st) { return done.indexOf(st) >= 0; }).length;
      body.replaceChildren(
        h('div', null, h('div', { class: 'label' }, 'Checklist'), h('h2', { style: 'margin:4px 0 0' }, list.name),
          h('div', { class: 'small muted' }, count + ' of ' + list.steps.length + ' done')),
        h('div', { class: 'checklist' }, list.steps.map(function (step) {
          var on = done.indexOf(step) >= 0;
          return h('label', { class: 'check' + (on ? ' on' : '') },
            h('input', { type: 'checkbox', checked: on, onChange: function () {
              if (on) done = done.filter(function (x) { return x !== step; }); else done.push(step);
              save(); draw();
            } }), h('span', null, step));
        })),
        h('div', { class: 'btn-row' },
          h('button', { type: 'button', class: 'btn small', onClick: function () { done = []; save(); draw(); } }, 'Start over'),
          h('button', { type: 'button', class: 'btn small dark', onClick: closeDialog }, count === list.steps.length ? 'All done' : 'Close')),
        h('div', { class: 'small muted' }, 'Ticks are saved on this phone or computer. Greg and Lori edit the steps on the Checklists tab of the Sheet.'));
    }
    draw();
    openDialog(body);
  }
  function checklistButtons(small) {
    var lists = S.data.checklists || [];
    if (!lists.length) return null;
    return h('div', { class: 'btn-row' }, lists.map(function (l) {
      return h('button', { type: 'button', class: 'btn ' + (small ? 'small' : ''), onClick: function () { checklistDialog(l); } }, l.name);
    }));
  }

  function requestView() {
    var d = S.draft || {};
    var st = { start: d.start || '', end: d.end || '', rooms: (d.rooms || []).slice(), owner: isAdmin() };
    S.draft = null;
    var s = S.data.settings;
    var err = h('div', { role: 'alert' });
    var dates = dateRangeField(st, function () { picker.redraw(); extrasEl.redraw && extrasEl.redraw(); });
    var picker = roomPicker(st, null, function () {});
    var extrasEl = extrasPicker(st, null);
    var who = h('input', { type: 'text', maxlength: '200', placeholder: 'Everyone coming', value: me().role === 'admin' ? '' : me().name });
    var guests = h('input', { type: 'number', min: '1', max: '30', value: '2' });
    var note = h('textarea', { maxlength: '1000', placeholder: 'Anything Greg and Lori should know' });
    var friendIn = h('input', { type: 'text', maxlength: '60', placeholder: 'The Smiths' });
    var friendField = h('label', { class: 'field hidden' }, h('span', null, 'Friend\'s name'), friendIn);
    var forSel = isAdmin() ? h('select', { onChange: function () {
        st.owner = !forSel.value;
        friendField.classList.toggle('hidden', forSel.value !== 'OTHER');
        picker.redraw();
      } }, h('option', { value: '' }, 'Us (our own stay)'),
      S.data.members.filter(function (m) { return m.email !== me().email; }).map(function (m) { return h('option', { value: m.email }, m.name); }),
      h('option', { value: 'OTHER' }, 'Other (friends)')) : null;
    var submit = h('button', { class: 'btn dark', type: 'submit' }, isAdmin() ? 'Book it' : 'Send to Greg and Lori');

    var form = h('form', { class: 'stack form', novalidate: true, onSubmit: function (e) {
      e.preventDefault(); err.replaceChildren();
      submit.disabled = true;
      act('createRequest', { start: st.start, end: st.end, rooms: st.rooms, who: who.value, guests: guests.value, note: note.value, extras: st.extras,
                             forEmail: forSel ? forSel.value : '', friendName: friendIn.value },
          isAdmin() ? 'Booked and added to the Palma calendar.' : 'Sent. Greg and Lori will get an email.', true)
        .then(function () { location.hash = isAdmin() ? '#/calendar' : '#/trips'; })
        .catch(function (e2) { submit.disabled = false; err.replaceChildren(h('div', { class: 'warn' }, (e2 && e2.message) || 'Could not send.')); });
    } },
      picker,
      h('div', { class: 'field' }, h('span', null, 'Dates'), dates),
      h('div', { class: 'small muted' }, 'Check in ' + s.checkIn + ' · check out ' + s.checkOut + (isAdmin() ? '' : ' · up to ' + s.maxNights + ' nights')),
      forSel ? h('label', { class: 'field' }, h('span', null, 'Booking for'), forSel) : null,
      forSel ? friendField : null,
      h('div', { class: 'grid2' },
        h('label', { class: 'field' }, h('span', null, 'Who\'s coming'), who),
        h('label', { class: 'field' }, h('span', null, 'Number of guests'), guests)),
      extrasEl,
      h('label', { class: 'field' }, h('span', null, isAdmin() ? 'Note' : 'Note for Greg and Lori'), note),
      s.houseRules && !isAdmin() ? h('div', { class: 'card sand small' }, h('div', { class: 'label', style: 'margin-bottom:4px' }, 'House rules'), s.houseRules) : null,
      err,
      h('div', { class: 'btn-row' }, submit, h('a', { class: 'btn ghost', href: '#/calendar' }, 'Back to calendar')));

    shell('request', h('div', null,
      h('div', { class: 'page-head' }, h('div', null, h('div', { class: 'label' }, isAdmin() ? 'Book or block dates' : 'New request'), h('h1', null, 'Request a stay'))),
      form));
  }

  // ------------------------------------------------------------ my trips + notifications
  function tripsView() {
    var mine = S.data.bookings.filter(function (b) { return b.mine; }).sort(function (a, b) { return a.start < b.start ? 1 : -1; });
    var upcoming = mine.filter(function (b) { return b.end >= today() && (b.status === 'approved' || b.status === 'pending'); }).reverse();
    var closed = mine.filter(function (b) { return (b.status === 'declined' || b.status === 'cancelled') && b.end >= plus(today(), -60); });

    function tripCard(b, actions) {
      return h('div', { class: 'card stack', style: 'gap:8px' },
        h('div', { style: 'display:flex;justify-content:space-between;gap:12px;align-items:center' },
          h('b', { style: 'font-size:15px' }, roomsLabel(b.rooms)),
          h('span', { class: 'chip ' + b.status }, b.status === 'approved' ? 'Booked' : b.status)),
        h('div', null, range(b), h('span', { class: 'muted' }, ' · ' + b.guests + (b.guests === 1 ? ' guest' : ' guests'))),
        extrasLabel(b.extras) ? h('div', { class: 'small' }, h('span', { class: 'muted' }, 'Extras: '), extrasLabel(b.extras)) : null,
        b.status === 'approved' && b.start <= plus(today(), 3) ? checklistButtons(true) : null,
        b.modified ? h('div', { class: 'ok' }, 'Greg and Lori adjusted this stay.') : null,
        b.adminNote ? h('div', { class: 'quote' }, 'Greg and Lori: "' + b.adminNote + '"') : null,
        actions ? h('div', { class: 'btn-row' }, h('button', { class: 'btn small', type: 'button', onClick: function () { cancelStay(b); } },
          b.status === 'pending' ? 'Withdraw request' : 'Cancel stay')) : null);
    }

    shell('trips', h('div', null,
      h('div', { class: 'page-head' }, h('div', null, h('div', { class: 'label' }, me().name), h('h1', null, 'My trips')),
        h('a', { class: 'btn small dark', href: '#/request' }, 'Request dates')),
      h('div', { class: 'stack', style: 'max-width:760px' },
        upcoming.length ? upcoming.map(function (b) { return tripCard(b, true); }) : h('div', { class: 'card muted' }, 'No upcoming stays. Pick some dates.'),
        closed.length ? h('div', { class: 'label', style: 'margin-top:12px' }, 'Declined or cancelled') : null,
        closed.map(function (b) { return tripCard(b, false); }),
        h('p', { class: 'small muted' }, 'Past stays and your nights at Palma are on ', h('a', { href: '#/profile' }, 'your profile'), '.'))));
  }

  // ------------------------------------------------------------ profile (reached from the avatar in the top corner)
  function shrinkPhoto(file) {
    return new Promise(function (resolve, reject) {
      if (!file || !/^image\//.test(file.type)) return reject(new Error('Pick a photo file.'));
      var reader = new FileReader();
      reader.onerror = function () { reject(new Error('Could not read that photo.')); };
      reader.onload = function () {
        var img = new Image();
        img.onerror = function () { reject(new Error('Could not open that photo.')); };
        img.onload = function () {
          var size = 192, c = document.createElement('canvas'); c.width = size; c.height = size;
          var side = Math.min(img.width, img.height);
          c.getContext('2d').drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
          var q = 0.82, url = c.toDataURL('image/jpeg', q);
          while (url.length > 44000 && q > 0.4) { q -= 0.12; url = c.toDataURL('image/jpeg', q); }
          resolve(url);
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function profileView() {
    var m = me(), year = today().slice(0, 4);
    var stays = S.data.bookings.filter(function (b) { return b.mine && b.status === 'approved'; });
    function nightsIn(b, from, to) {           // nights of stay b that fall in [from, to)
      var s0 = b.start > from ? b.start : from, e0 = b.end < to ? b.end : to;
      return e0 > s0 ? diff(s0, e0) : 0;
    }
    var yStart = year + '-01-01', yEnd = (Number(year) + 1) + '-01-01';
    var stayed = stays.reduce(function (n, b) { return n + nightsIn(b, yStart, today() < yEnd ? today() : yEnd); }, 0);
    var ahead = stays.reduce(function (n, b) { return n + nightsIn(b, today() > yStart ? today() : yStart, yEnd); }, 0);
    var past = stays.filter(function (b) { return b.end <= today(); }).sort(function (a, b) { return a.start < b.start ? 1 : -1; });

    var photo = m.photo || '';
    var face = h('div', { class: 'avatar big' + (isAdmin() ? ' admin' : '') }, avatarInner({ name: m.name, photo: photo }, 96));
    var fileIn = h('input', { type: 'file', accept: 'image/*', class: 'hidden', onChange: function () {
      shrinkPhoto(fileIn.files[0]).then(function (url) {
        photo = url; face.replaceChildren(avatarInner({ name: m.name, photo: photo }, 96)); removeBtn.classList.remove('hidden');
      }).catch(function (e) { toast(e.message, true); });
    } });
    var removeBtn = h('button', { type: 'button', class: 'btn ghost small' + (photo ? '' : ' hidden'), onClick: function () {
      photo = ''; face.replaceChildren(avatarInner({ name: m.name, photo: '' }, 96)); removeBtn.classList.add('hidden');
    } }, 'Remove');

    var home = h('input', { type: 'text', maxlength: '80', value: m.home || '', placeholder: 'San Diego, CA', autocomplete: 'address-level2' });
    var phone = h('input', { type: 'tel', value: m.phone || '', placeholder: '(555) 555 5555', autocomplete: 'tel' });
    var pref = m.notify || 'email';
    var radios = h('div', { class: 'segmented', style: 'grid-template-columns:repeat(3,minmax(0,1fr))', role: 'group', 'aria-label': 'Notify me by' });
    function drawRadios() {
      radios.replaceChildren();
      [['email', 'Email'], ['text', 'Text'], ['both', 'Both']].forEach(function (o) {
        add(radios, h('button', { type: 'button', class: pref === o[0] ? 'on' : '', 'aria-pressed': pref === o[0] ? 'true' : 'false',
          onClick: function () { pref = o[0]; drawRadios(); } }, o[1]));
      });
    }
    drawRadios();
    var errBox = h('div', { role: 'alert' });
    var save = h('button', { type: 'submit', class: 'btn dark' }, 'Save profile');

    var form = h('form', { class: 'card stack', novalidate: true, onSubmit: function (e) {
      e.preventDefault(); errBox.replaceChildren(); save.disabled = true;
      act('saveProfile', { home: home.value, phone: phone.value, notify: pref, photo: photo }, 'Profile saved.', true)
        .catch(function (e2) { save.disabled = false; errBox.replaceChildren(h('div', { class: 'warn' }, (e2 && e2.message) || 'Could not save.')); });
    } },
      h('div', { class: 'profile-head' }, face,
        h('div', { class: 'stack', style: 'gap:6px' },
          h('h2', null, m.name),
          h('div', { class: 'btn-row' },
            h('button', { type: 'button', class: 'btn small', onClick: function () { fileIn.click(); } }, photo ? 'Change photo' : 'Add photo'),
            removeBtn, fileIn))),
      h('div', { class: 'grid2' },
        h('label', { class: 'field' }, h('span', null, 'Email'), h('input', { type: 'text', value: m.email, readonly: true, 'aria-readonly': 'true', style: 'background:var(--sand-wash)' })),
        h('label', { class: 'field' }, h('span', null, 'Mobile'), phone)),
      h('div', { class: 'grid2' },
        h('label', { class: 'field' }, h('span', null, 'Home'), home),
        h('label', { class: 'field' }, h('span', null, 'Club member number'), h('input', { type: 'text', value: m.member || 'Not set', readonly: true, 'aria-readonly': 'true', style: 'background:var(--sand-wash)' }))),
      h('div', { class: 'field' }, h('span', null, 'Notify me by'), radios),
      !S.data.textsEnabled ? h('div', { class: 'small muted' }, 'Texts are not switched on yet. Until they are, everything comes by email.') : null,
      h('div', { class: 'small muted' }, 'Your email comes from your Google account and is how you sign in.'),
      errBox, h('div', null, save));

    var statsCard = h('div', { class: 'card sand stack', style: 'gap:10px' },
      h('div', { class: 'label' }, 'Palma in ' + year),
      h('div', { class: 'stats' },
        h('div', null, h('b', null, String(stayed)), h('span', null, stayed === 1 ? 'night stayed' : 'nights stayed')),
        h('div', null, h('b', null, String(ahead)), h('span', null, ahead === 1 ? 'night booked ahead' : 'nights booked ahead')),
        h('div', null, h('b', null, String(past.length)), h('span', null, past.length === 1 ? 'past trip' : 'past trips'))));

    var pastCard = h('div', { class: 'card stack', style: 'gap:4px' },
      h('div', { class: 'label', style: 'margin-bottom:4px' }, 'Past trips'),
      past.length ? past.slice(0, 20).map(function (b) {
        return h('div', { class: 'list-item' },
          h('div', null, h('b', null, roomsLabel(b.rooms)), h('div', { class: 'muted small' }, range(b) + (b.who ? ' · ' + b.who : ''))),
          h('span', { class: 'muted small' }, parse(b.start).getFullYear()));
      }) : h('div', { class: 'muted small' }, 'No past trips yet.'));

    var securityCard = h('div', { class: 'card stack', style: 'gap:8px' },
      h('div', { class: 'label' }, 'Sign in and security'),
      h('div', { class: 'small' }, 'Signed in with Google as ', h('b', null, m.email), isAdmin() ? ' · approver' : ''),
      h('div', { class: 'small muted' }, 'Palma never sees your password. Keep 2 Step Verification on in your Google account, and sign out on shared computers.'),
      h('div', null, h('button', { type: 'button', class: 'btn small', onClick: signOut }, 'Sign out')));

    shell('profile', h('div', null,
      h('div', { class: 'page-head' }, h('div', null, h('div', { class: 'label' }, 'Your profile'), h('h1', null, 'Profile and notifications'))),
      h('div', { class: 'two-col' },
        h('div', { class: 'main-col stack' }, form, pastCard),
        h('div', { class: 'side-col stack' }, statsCard, securityCard))));
  }

  // ------------------------------------------------------------ parents: requests
  function requestsView(focusId) {
    if (!isAdmin()) { location.hash = '#/calendar'; return; }
    var pending = S.data.bookings.filter(function (b) { return b.status === 'pending'; }).sort(function (a, b) { return a.start < b.start ? -1 : 1; });
    var booked = S.data.bookings.filter(function (b) { return b.status === 'approved' && b.end >= today(); }).sort(function (a, b) { return a.start < b.start ? -1 : 1; });

    function card(b) {
      var editing = focusId === b.id;
      var clashBooked = conflicts(b, ['approved']), clashAsked = conflicts(b, ['pending']);
      var st = { start: b.start, end: b.end, rooms: b.rooms.slice(), owner: !!b.owner, extras: JSON.parse(JSON.stringify(b.extras || {})) };
      var noteIn = h('textarea', { maxlength: '1000', placeholder: 'Optional. Goes in the email to ' + b.name + '.' }, b.adminNote || '');
      var errBox = h('div', { role: 'alert' });

      function send(decision) {
        var payload = { id: b.id, decision: decision, adminNote: noteIn.value };
        if (editing) { payload.start = st.start; payload.end = st.end; payload.rooms = st.rooms; payload.guests = guestsIn.value; payload.extras = st.extras; }
        var msg = { approve: 'Approved. ' + b.name + ' gets an email and it is on the Palma calendar.', decline: 'Declined. ' + b.name + ' gets an email.', save: 'Changes saved.' }[decision];
        act('decide', payload, msg, true).then(function () { if (location.hash !== '#/requests') location.hash = '#/requests'; })
          .catch(function (e) { errBox.replaceChildren(h('div', { class: 'warn' }, (e && e.message) || 'Could not save.')); });
      }

      var guestsIn = h('input', { type: 'number', min: '1', max: '30', value: String(b.guests) });
      var editBlock = editing ? h('div', { class: 'stack', style: 'border-top:1px solid var(--line);padding-top:14px' },
        h('div', { class: 'field' }, h('span', null, 'Dates'), dateRangeField(st, function () { picker.redraw(); exEl.redraw && exEl.redraw(); }, b.id)),
        (picker = roomPicker(st, b.id, function () {})),
        h('label', { class: 'field', style: 'max-width:160px' }, h('span', null, 'Guests'), guestsIn),
        (exEl = extrasPicker(st, b.id))) : null;
      var picker, exEl;

      return h('div', { class: 'card stack', id: 'req-' + b.id, style: 'gap:10px' },
        h('div', { style: 'display:flex;justify-content:space-between;align-items:baseline;gap:12px' },
          h('b', { style: 'font-size:16px' }, b.name), h('span', { class: 'chip ' + b.status }, b.status === 'approved' ? 'Booked' : 'Waiting')),
        h('div', { class: 'facts' },
          h('div', null, h('span', { class: 'label' }, 'Dates'), range(b)),
          h('div', null, h('span', { class: 'label' }, 'Where'), roomsLabel(b.rooms)),
          h('div', null, h('span', { class: 'label' }, 'Guests'), b.guests + (b.who ? ' · ' + b.who : '')),
          extrasLabel(b.extras) ? h('div', null, h('span', { class: 'label' }, 'Extras'), extrasLabel(b.extras)) : null),
        b.note ? h('div', { class: 'quote' }, '"' + b.note + '"') : null,
        hasCleaning(b) ? h('div', { class: 'small muted' }, 'Holds ' + pretty(b.end) + ' for cleaning.') : null,
        clashBooked.length ? h('div', { class: 'warn' }, 'Clashes with ' + clashBooked.map(function (o) { return blockNote(b, o).replace(/^Booked: /, ''); }).join(', ') + '. Change dates or rooms before approving.')
          : clashAsked.length ? h('div', { class: 'warn' }, 'Overlaps a request from ' + clashAsked.map(function (o) { return o.name + ' (' + roomsLabel(o.rooms) + ')'; }).join(', ') + '.')
          : b.status === 'pending' ? h('div', { class: 'ok' }, 'No conflicts.') : null,
        editBlock,
        b.status === 'pending' || editing ? h('label', { class: 'field' }, h('span', null, 'Note to ' + b.name), noteIn) : null,
        errBox,
        h('div', { class: 'btn-row' },
          b.status === 'pending' ? h('button', { class: 'btn blue small', type: 'button', disabled: !editing && clashBooked.length > 0, onClick: function () { send('approve'); } }, editing ? 'Save and approve' : 'Approve') : null,
          b.status === 'approved' && editing ? h('button', { class: 'btn blue small', type: 'button', onClick: function () { send('save'); } }, 'Save changes') : null,
          h('button', { class: 'btn small', type: 'button', onClick: function () { send('decline'); } }, b.status === 'pending' ? 'Decline' : 'Cancel stay'),
          editing ? h('a', { class: 'btn small ghost', href: '#/requests' }, 'Stop editing')
                  : h('a', { class: 'btn small ghost', href: '#/requests/' + b.id }, 'Change dates or rooms')));
    }

    var roomsCard = h('div', { class: 'card sand stack', style: 'gap:6px' },
      h('div', { class: 'label' }, 'Rooms open for booking'),
      h('div', { class: 'small muted' }, 'Turn a room off to hide it from the calendar and requests, like the casita addition until it is built.'),
      S.data.rooms.map(function (r) {
        var on = r.active !== false;
        var sw = h('input', { type: 'checkbox', role: 'switch', checked: on, 'aria-label': r.name + ' open for booking',
          onChange: function () {
            sw.disabled = true;
            act('setRoomActive', { id: r.id, active: sw.checked }, r.name + (sw.checked ? ' is open for booking.' : ' is hidden for now.'))
              .catch(function () { sw.checked = on; sw.disabled = false; });
          } });
        return h('label', { class: 'list-item', style: 'cursor:pointer' },
          h('span', null, h('b', null, r.name), h('span', { class: 'small muted' }, '  ' + r.beds + (r.bookable ? '' : ' · yours'))),
          h('span', { style: 'display:flex;align-items:center;gap:10px' },
            h('span', { class: 'room-status', style: 'color:' + (on ? 'var(--blue-ink)' : 'var(--muted)') }, on ? 'Open' : 'Not built yet'),
            h('span', { class: 'switch' }, sw, h('span', { class: 'slider', 'aria-hidden': 'true' }))));
      }));

    var allExtras = S.data.extras || [];
    var extrasCard = h('div', { class: 'card sand stack', style: 'gap:6px' },
      h('div', { class: 'label' }, 'Extras people can ask for'),
      h('div', { class: 'small muted' }, 'Turn an item off to take it off the request page. Add new items, or change how many the house has, on the Extras tab of the Palma Stays Sheet.'),
      allExtras.length ? allExtras.map(function (x) {
        var on = x.active !== false;
        var sw = h('input', { type: 'checkbox', role: 'switch', checked: on, 'aria-label': x.name + ' offered',
          onChange: function () {
            sw.disabled = true;
            act('setExtraActive', { id: x.id, active: sw.checked }, x.name + (sw.checked ? ' is on the request page.' : ' is off the request page.'))
              .catch(function () { sw.checked = on; sw.disabled = false; });
          } });
        return h('label', { class: 'list-item', style: 'cursor:pointer' },
          h('span', null, h('b', null, x.name), h('span', { class: 'small muted' }, '  ' + x.qty + ' at the house')),
          h('span', { style: 'display:flex;align-items:center;gap:10px' },
            h('span', { class: 'room-status', style: 'color:' + (on ? 'var(--blue-ink)' : 'var(--muted)') }, on ? 'Offered' : 'Off'),
            h('span', { class: 'switch' }, sw, h('span', { class: 'slider', 'aria-hidden': 'true' }))));
      }) : h('div', { class: 'small' }, 'No items yet. Add rows on the Extras tab of the Sheet.'));

    // Visual view: pending requests stand out on the timeline, booked stays fade back. Tap a request to jump to it.
    if (!S.reqStart) S.reqStart = weekStart(pending.length && pending[0].start > today() ? pending[0].start : today());
    var focusB = focusId && S.data.bookings.filter(function (x) { return x.id === focusId; })[0];
    if (focusB && (focusB.start < S.reqStart || focusB.start >= plus(S.reqStart, DAYS))) S.reqStart = weekStart(focusB.start);
    var visual = h('div', { class: 'stack', style: 'gap:10px' },
      h('div', { style: 'display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap' },
        h('div', { class: 'legend' },
          h('span', null, h('i', { class: 'sw pending' }), 'Waiting on you'),
          h('span', null, h('i', { class: 'sw approved' }), 'Booked'),
          h('span', null, h('i', { class: 'sw cleaning' }), 'Cleaning'),
          h('span', { class: 'muted' }, pretty(S.reqStart) + ' to ' + pretty(plus(S.reqStart, DAYS - 1)))),
        h('div', { class: 'cal-controls' },
          h('button', { class: 'btn small', type: 'button', 'aria-label': 'Earlier', onClick: function () { S.reqStart = plus(S.reqStart, -14); route(); } }, '‹'),
          h('button', { class: 'btn small', type: 'button', onClick: function () { S.reqStart = null; route(); } }, 'Next request'),
          h('button', { class: 'btn small', type: 'button', 'aria-label': 'Later', onClick: function () { S.reqStart = plus(S.reqStart, 14); route(); } }, '›'))),
      timeline(S.reqStart, { dimApproved: true, focus: focusId,
        onBar: function (b) { location.hash = '#/requests/' + b.id; } }),
      h('div', { class: 'small muted' }, 'Tap a request on the timeline to see it below, then approve, decline or change it.'));

    shell('requests', h('div', null,
      h('div', { class: 'page-head' }, h('div', null, h('div', { class: 'label' }, 'Greg and Lori'), h('h1', null, pending.length ? 'Waiting on you' : 'All caught up')),
        h('a', { class: 'btn small dark', href: '#/request' }, 'Book or block dates')),
      visual,
      h('div', { class: 'stack', style: 'margin-top:20px' },
        pending.length ? pending.map(card) : h('div', { class: 'card muted' }, 'No requests waiting.'),
        h('div', { class: 'label', style: 'margin-top:16px' }, 'Upcoming booked stays'),
        booked.length ? booked.map(card) : h('div', { class: 'card muted' }, 'Nothing booked yet.'),
        h('div', { style: 'margin-top:16px' }, roomsCard),
        h('div', { style: 'margin-top:16px' }, extrasCard))));
    if (focusId) { var el = document.getElementById('req-' + focusId); if (el) { el.classList.add('focus'); el.scrollIntoView({ block: 'start' }); } }
  }

  // ------------------------------------------------------------ house info
  function infoView() {
    var sections = [];
    S.data.info.forEach(function (i) {
      var sec = sections.filter(function (s) { return s.name === i.section; })[0];
      if (!sec) { sec = { name: i.section, items: [] }; sections.push(sec); }
      sec.items.push(i);
    });
    function safeLink(u) { return /^(https:\/\/|mailto:)/i.test(u || '') ? u : null; }
    function linkText(u) {
      if (/^mailto:/i.test(u)) return u.slice(7);
      if (/maps\.(apple|google)\./i.test(u)) return 'Directions';
      return 'Open link';
    }
    shell('info', h('div', null,
      h('div', { class: 'page-head' }, h('div', null, h('div', { class: 'label' }, 'Palma · La Quinta'), h('h1', null, 'House info'))),
      (S.data.checklists || []).length ? h('section', { class: 'card sand', style: 'margin-bottom:16px' },
        h('div', { class: 'label', style: 'margin-bottom:6px' }, 'Checklists'),
        h('p', { class: 'small muted', style: 'margin:0 0 10px' }, 'Tick through these when you open or close up the house.'),
        checklistButtons(false)) : null,
      h('div', { class: 'info-grid' }, sections.map(function (sec) {
        return h('section', { class: 'card' }, h('div', { class: 'label', style: 'margin-bottom:6px' }, sec.name),
          sec.items.map(function (i) {
            var link = safeLink(i.link);
            return h('div', { class: 'info-item' }, h('b', null, i.title), i.detail ? h('p', null, i.detail) : null,
              i.phone ? h('p', null, h('a', { href: 'tel:' + String(i.phone).replace(/[^\d+]/g, '') }, i.phone)) : null,
              link ? h('p', null, h('a', { href: link, target: /^mailto:/i.test(link) ? null : '_blank', rel: 'noopener noreferrer' }, linkText(link))) : null);
          }));
      })),
      familyCard(), wifiCard()));
  }

  function prettyPhone(p) {
    var d = String(p || '').replace(/\D/g, '');
    if (d.length === 11 && d[0] === '1') d = d.slice(1);
    return d.length === 10 ? '(' + d.slice(0, 3) + ') ' + d.slice(3, 6) + '-' + d.slice(6) : String(p || '');
  }
  function familyCard() {
    var fam = (S.data.family || []).filter(function (f) { return f.home || f.phone; });
    if (!fam.length) return null;
    return h('section', { class: 'card', style: 'margin-top:16px' },
      h('div', { class: 'label', style: 'margin-bottom:6px' }, 'Family'),
      h('div', { class: 'family-grid' }, fam.map(function (f) {
        return h('div', { class: 'family-item' },
          h('div', { class: 'avatar' }, avatarInner(f, 34)),
          h('div', null, h('b', null, f.name), f.home ? h('div', { class: 'small muted' }, f.home) : null,
            f.phone ? h('a', { class: 'small', href: 'tel:' + String(f.phone).replace(/[^\d+]/g, '') }, prettyPhone(f.phone)) : null));
      })));
  }
  // WiFi QR: phones join by pointing the camera at it. Standard WIFI: payload, special characters escaped.
  function wifiCard() {
    var w = S.data.wifi;
    if (!w || !w.name || typeof qrcode !== 'function') return null;
    function esc(v) { return String(v).replace(/([\\;,:"])/g, '\\$1'); }
    var payload = 'WIFI:T:' + (w.password ? 'WPA' : 'nopass') + ';S:' + esc(w.name) + ';' + (w.password ? 'P:' + esc(w.password) + ';' : '') + ';';
    var qr = qrcode(0, 'M'); qr.addData(payload); qr.make();
    var n = qr.getModuleCount(), q = 4, size = n + q * 2, path = '';
    for (var r = 0; r < n; r++) for (var c = 0; c < n; c++) if (qr.isDark(r, c)) path += 'M' + (c + q) + ' ' + (r + q) + 'h1v1h-1z';
    var NS = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + size + ' ' + size); svg.setAttribute('class', 'wifi-qr');
    svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'QR code to join the ' + w.name + ' WiFi');
    var bg = document.createElementNS(NS, 'rect'); bg.setAttribute('width', size); bg.setAttribute('height', size); bg.setAttribute('fill', '#fff');
    var fg = document.createElementNS(NS, 'path'); fg.setAttribute('d', path); fg.setAttribute('fill', '#1C1C1C');
    svg.appendChild(bg); svg.appendChild(fg);
    var pw = h('code', { class: 'wifi-pw' }, '••••••••');
    var shown = false;
    var toggle = w.password ? h('button', { type: 'button', class: 'btn small ghost', onClick: function () {
      shown = !shown; pw.textContent = shown ? w.password : '••••••••'; toggle.textContent = shown ? 'Hide' : 'Show password';
    } }, 'Show password') : null;
    return h('section', { class: 'card wifi-card', style: 'margin-top:16px' },
      svg,
      h('div', { class: 'stack', style: 'gap:6px' },
        h('div', { class: 'label' }, 'WiFi'),
        h('h2', { style: 'margin:0' }, w.name),
        w.password ? h('div', { style: 'display:flex;align-items:center;gap:10px;flex-wrap:wrap' }, pw, toggle) : h('div', { class: 'small muted' }, 'No password'),
        h('p', { class: 'small muted' }, 'Point your phone camera at the code and tap the banner to join.')));
  }

  // ------------------------------------------------------------ router
  function route() {
    if (!S.data) return;
    closeDialog();
    var parts = (location.hash || '#/calendar').replace(/^#\//, '').split('/');
    var view = parts[0] || 'calendar';
    if (view === 'request') return requestView();
    if (view === 'trips') return tripsView();
    if (view === 'profile') return profileView();
    if (view === 'requests') return requestsView(parts[1]);
    if (view === 'info') return infoView();
    return calendarView();
  }

  function start() {
    if (!API.hasSession()) return renderSignIn();
    app.replaceChildren(h('div', { class: 'loading' }, 'Loading Palma…'));
    load().then(route).catch(handleError);
  }

  window.addEventListener('hashchange', route);
  dialog.addEventListener('click', function (e) { if (e.target === dialog) closeDialog(); });
  start();
})();
