/**
 * モック画面。Worker が文字列として返す。Static Assets は使わない。
 * 投稿、スレッド、ボタン、本人だけのメッセージ、モーダルの構造が Slack と同じように読み取れる形にし、
 * Slack のロゴや配色は真似ない。
 * 注意: この文字列はテンプレートリテラルなので、中の JavaScript ではバッククォートと「$」+「{」を使わない。
 */
export const PAGE_HTML = String.raw`<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>ヘルパゴス モック</title>
<style>
  :root {
    --sand: #f6f1e7;
    --paper: #fffdf8;
    --ink: #2b2a26;
    --muted: #7a7364;
    --line: #e4dccb;
    --sea: #1f6f78;
    --sea-soft: #e3f0f0;
    --coral: #c4553a;
    --coral-soft: #f8e6df;
    --leaf: #4f7a3a;
    --radius: 10px;
  }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: "Hiragino Sans", "Noto Sans JP", "Yu Gothic UI", system-ui, sans-serif; background: var(--sand); color: var(--ink); font-size: 14px; line-height: 1.6; }
  header.top { display: flex; align-items: center; gap: 16px; padding: 10px 20px; background: var(--sea); color: #fff; }
  header.top h1 { margin: 0; font-size: 16px; font-weight: 700; letter-spacing: .05em; }
  header.top .clock { font-variant-numeric: tabular-nums; font-size: 15px; }
  header.top .badge { font-size: 12px; padding: 2px 8px; border-radius: 99px; background: rgba(255,255,255,.18); }
  header.top .as { margin-left: auto; font-size: 13px; }
  main { display: grid; grid-template-columns: minmax(0, 1fr) 360px; gap: 16px; padding: 16px 20px; align-items: start; }
  @media (max-width: 960px) { main { grid-template-columns: 1fr; } }

  .channel { background: var(--paper); border: 1px solid var(--line); border-radius: var(--radius); min-height: 70vh; }
  .channel > h2 { margin: 0; padding: 10px 16px; border-bottom: 1px solid var(--line); font-size: 14px; color: var(--muted); font-weight: 600; }
  .feed { padding: 8px 0; }
  .empty { padding: 32px 16px; color: var(--muted); text-align: center; }
  .post { display: grid; grid-template-columns: 36px minmax(0, 1fr); gap: 10px; padding: 10px 16px; }
  .post + .post { border-top: 1px dashed var(--line); }
  .avatar { width: 36px; height: 36px; border-radius: 8px; background: var(--sea-soft); display: grid; place-items: center; font-size: 20px; }
  .who { font-weight: 700; font-size: 13px; }
  .who .edited { font-weight: 400; color: var(--muted); font-size: 11px; margin-left: 6px; }
  .blk-header { font-size: 16px; font-weight: 700; margin: 2px 0 4px; }
  .blk-section { margin: 4px 0; white-space: normal; }
  .blk-context { margin: 4px 0; color: var(--muted); font-size: 12px; }
  .blk-divider { border: 0; border-top: 1px solid var(--line); margin: 8px 0; }
  .blk-actions { display: flex; flex-wrap: wrap; gap: 8px; margin: 8px 0 4px; }
  .blk-unknown { color: var(--coral); font-size: 12px; }
  button { font: inherit; cursor: pointer; border-radius: 8px; border: 1px solid var(--line); background: #fff; padding: 5px 12px; color: var(--ink); }
  button:hover { border-color: var(--sea); }
  button.primary { background: var(--sea); border-color: var(--sea); color: #fff; }
  button.danger { background: var(--coral); border-color: var(--coral); color: #fff; }
  button:focus-visible, select:focus-visible, input:focus-visible { outline: 2px solid var(--sea); outline-offset: 2px; }
  .thread { margin-top: 8px; border-left: 3px solid var(--sea-soft); padding-left: 10px; }
  .thread summary { cursor: pointer; color: var(--sea); font-size: 12px; font-weight: 600; }
  .reply { font-size: 13px; padding: 3px 0; }

  aside { display: flex; flex-direction: column; gap: 12px; }
  .panel { background: var(--paper); border: 1px solid var(--line); border-radius: var(--radius); padding: 12px 14px; }
  .panel h3 { margin: 0 0 8px; font-size: 13px; color: var(--muted); font-weight: 700; letter-spacing: .04em; }
  .row { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin: 6px 0; }
  select, input { font: inherit; padding: 4px 6px; border: 1px solid var(--line); border-radius: 6px; background: #fff; }
  .note { font-size: 12px; color: var(--muted); }
  .status { font-size: 12px; padding: 6px 8px; border-radius: 6px; background: var(--sea-soft); white-space: pre-wrap; }
  .status.error { background: var(--coral-soft); color: var(--coral); }
  .eph { font-size: 13px; padding: 6px 8px; border-radius: 6px; background: var(--sand); margin: 4px 0; }
  .eph small { color: var(--muted); display: block; font-size: 11px; }
  details.debug pre { font-size: 11px; overflow: auto; max-height: 360px; background: var(--sand); padding: 8px; border-radius: 6px; margin: 6px 0 0; }
  table.mini { border-collapse: collapse; width: 100%; font-size: 12px; }
  table.mini th, table.mini td { border-bottom: 1px solid var(--line); padding: 3px 4px; text-align: left; }
  .weather { display: flex; gap: 3px; flex-wrap: wrap; font-size: 12px; }
  .weather span { padding: 1px 5px; border-radius: 4px; background: var(--sand); }
  .weather span.today { outline: 2px solid var(--sea); }

  .overlay { position: fixed; inset: 0; background: rgba(43,42,38,.45); display: grid; place-items: center; padding: 16px; }
  .modal { background: var(--paper); border-radius: var(--radius); width: min(460px, 100%); box-shadow: 0 12px 40px rgba(0,0,0,.25); }
  .modal header { padding: 12px 16px; border-bottom: 1px solid var(--line); font-weight: 700; }
  .modal .body { padding: 12px 16px; }
  .modal footer { padding: 10px 16px; border-top: 1px solid var(--line); display: flex; justify-content: flex-end; gap: 8px; }
  .modal label.opt { display: block; padding: 4px 0; }
  .modal .input-label { font-weight: 700; margin: 6px 0; }
</style>
</head>
<body>
<header class="top">
  <h1>🏝 ヘルパゴス モック</h1>
  <span class="clock" id="clock">—</span>
  <span class="badge" id="dayKind"></span>
  <span class="as">操作するユーザー:
    <select id="user" aria-label="操作するユーザー"></select>
  </span>
</header>
<main>
  <section class="channel" aria-label="チャンネル">
    <h2># hellapagos</h2>
    <div class="feed" id="feed"></div>
  </section>
  <aside>
    <div class="panel">
      <h3>時刻</h3>
      <div class="row">
        <button class="primary" id="next">次の定時へ進む</button>
        <button id="rerun">同じ時刻で再実行</button>
      </div>
      <div class="note" id="nextLabel"></div>
      <div class="row">
        <input type="date" id="date" aria-label="日付">
        <select id="hour" aria-label="時刻"><option value="9">9:00</option><option value="17">17:00</option></select>
        <button id="jump">この日時へ進む</button>
      </div>
      <div class="note">休業日（土日、祝日、12/29〜1/3）は「次の定時」で飛ばします。日時を指定して休業日に進むと、定時処理は何もしません。</div>
    </div>
    <div class="panel">
      <h3>直前の操作</h3>
      <div class="status" id="status">準備完了</div>
    </div>
    <div class="panel">
      <h3>本人だけに見えるメッセージ</h3>
      <div id="ephemerals" class="note">なし</div>
    </div>
    <div class="panel">
      <h3>ダミーの住人</h3>
      <div class="row">
        行動:
        <select id="dKind" aria-label="ダミーの行動">
          <option value="fish">🎣 釣り</option><option value="water">💧 水汲み</option><option value="wood">🪓 伐採</option><option value="random">ランダム</option>
        </select>
        追加
        <select id="dExtra" aria-label="伐採の追加の本数"><option>0</option><option>1</option><option>2</option><option>3</option><option>4</option><option>5</option></select>本
      </div>
      <div class="row">
        <input type="number" id="dCount" min="1" max="30" value="5" style="width:64px" aria-label="追加する人数">人
        <button id="dAdd">参加させる</button>
        <button id="dAct">参加済みの全員を行動させる</button>
      </div>
      <div class="row">
        投票先: <select id="dTarget" aria-label="ダミーの投票先"><option value="random">ランダム</option></select>
        <button id="dVote">投票させる</button>
      </div>
    </div>
    <div class="panel">
      <h3>デバッグ（参加者には見えない情報）</h3>
      <div id="debugSummary" class="note">ゲームなし</div>
      <details class="debug"><summary>すべて見る</summary><pre id="debug"></pre></details>
      <div class="row"><button class="danger" id="reset">データを初期化</button></div>
    </div>
  </aside>
</main>
<div id="modalRoot"></div>
<script>
(function () {
  "use strict";
  var current = null;
  var userSel = document.getElementById("user");

  function esc(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function mrkdwn(s) {
    return esc(s).replace(/\*([^*\n]+)\*/g, "<strong>$1</strong>").replace(/\n/g, "<br>");
  }
  function el(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html !== undefined) e.innerHTML = html;
    return e;
  }

  function api(path, body) {
    var opts = body === undefined ? {} : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) };
    return fetch("/mock/api/" + path, opts).then(function (r) {
      return r.json().then(function (j) {
        if (!r.ok) throw new Error(j.error || ("HTTP " + r.status));
        return j;
      });
    });
  }

  function setStatus(text, isError) {
    var s = document.getElementById("status");
    s.textContent = text;
    s.className = "status" + (isError ? " error" : "");
  }

  function run(label, path, body) {
    setStatus(label + "…");
    return api(path, body).then(function (res) {
      setStatus(describe(label, res));
      return refresh();
    }).catch(function (e) { setStatus(label + ": " + e.message, true); return refresh(); });
  }

  function describe(label, res) {
    if (res.report) {
      var r = res.report;
      var job = r.job === "morning" ? "朝の処理" : r.job === "evening" ? "夕方の処理" : "定時ではない時刻";
      if (r.holiday) return label + ": " + r.date + " は休業日なので、" + job + "は何もしませんでした";
      return label + ": " + (r.date || "") + " の" + job + "を実行しました";
    }
    if (res.result) return label + ": " + res.result.done + "人が実行、" + res.result.skipped + "人は対象外";
    return label + ": 完了";
  }

  function renderBlocks(blocks, container, ctx) {
    (blocks || []).forEach(function (b) {
      if (b.type === "header") container.appendChild(el("div", "blk-header", esc(b.text.text)));
      else if (b.type === "section") container.appendChild(el("div", "blk-section", mrkdwn(b.text.text)));
      else if (b.type === "context") container.appendChild(el("div", "blk-context", b.elements.map(function (e) { return mrkdwn(e.text); }).join(" ")));
      else if (b.type === "divider") container.appendChild(el("hr", "blk-divider"));
      else if (b.type === "actions") {
        var row = el("div", "blk-actions");
        b.elements.forEach(function (btn) {
          var x = el("button", btn.style === "danger" ? "danger" : btn.style === "primary" ? "primary" : "", esc(btn.text.text));
          x.onclick = function () { run(btn.text.text, "action", { userId: userSel.value, actionId: btn.action_id, value: btn.value }); };
          row.appendChild(x);
        });
        container.appendChild(row);
      } else if (b.type === "input" && ctx && ctx.form) {
        renderInput(b, container, ctx.form);
      } else container.appendChild(el("div", "blk-unknown", "未対応のブロック: " + esc(b.type)));
    });
  }

  function renderInput(b, container, form) {
    container.appendChild(el("div", "input-label", esc(b.label.text)));
    var elem = b.element;
    if (elem.type === "radio_buttons") {
      elem.options.forEach(function (o) {
        var checked = elem.initial_option && elem.initial_option.value === o.value ? " checked" : "";
        container.appendChild(el("label", "opt", '<input type="radio" name="' + esc(b.block_id) + '" value="' + esc(o.value) + '"' + checked + "> " + esc(o.text.text)));
      });
      form[b.block_id] = function () { var c = container.querySelector('input[name="' + b.block_id + '"]:checked'); return c ? c.value : null; };
    } else if (elem.type === "static_select") {
      var sel = el("select");
      sel.appendChild(el("option", "", esc(elem.placeholder ? elem.placeholder.text : "選ぶ")));
      sel.firstChild.value = "";
      elem.options.forEach(function (o) {
        var opt = el("option", "", esc(o.text.text));
        opt.value = o.value;
        if (elem.initial_option && elem.initial_option.value === o.value) opt.selected = true;
        sel.appendChild(opt);
      });
      container.appendChild(sel);
      form[b.block_id] = function () { return sel.value || null; };
    } else container.appendChild(el("div", "blk-unknown", "未対応の入力: " + esc(elem.type)));
  }

  function renderFeed(posts) {
    var feed = document.getElementById("feed");
    feed.innerHTML = "";
    if (!posts.length) { feed.appendChild(el("div", "empty", "まだ投稿はありません。「次の定時へ進む」で 9:00 の朝の処理を動かすと、ゲームが始まります。")); return; }
    posts.forEach(function (p) {
      var post = el("article", "post");
      post.appendChild(el("div", "avatar", "🏝"));
      var body = el("div");
      body.appendChild(el("div", "who", "hellapagos" + (p.edited ? '<span class="edited">（編集済み）</span>' : "")));
      if (p.blocks) renderBlocks(p.blocks, body); else body.appendChild(el("div", "blk-section", mrkdwn(p.text)));
      if (p.replies.length) {
        var t = el("details", "thread");
        t.open = true;
        t.appendChild(el("summary", "", "スレッド " + p.replies.length + "件"));
        p.replies.forEach(function (r) { t.appendChild(el("div", "reply", mrkdwn(r.text))); });
        body.appendChild(t);
      }
      post.appendChild(body);
      feed.appendChild(post);
    });
    feed.lastChild.scrollIntoView({ block: "nearest" });
  }

  function renderModal(view) {
    var root = document.getElementById("modalRoot");
    root.innerHTML = "";
    if (!view) return;
    var form = {};
    var overlay = el("div", "overlay");
    var modal = el("div", "modal");
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    modal.appendChild(el("header", "", esc(view.title.text)));
    var body = el("div", "body");
    renderBlocks(view.blocks, body, { form: form });
    modal.appendChild(body);
    var foot = el("footer");
    var close = el("button", "", esc(view.close ? view.close.text : "閉じる"));
    close.onclick = function () { run("モーダルを閉じる", "close-modal", { userId: userSel.value }); };
    var submit = el("button", "primary", esc(view.submit ? view.submit.text : "送信"));
    submit.onclick = function () {
      var payload = { userId: userSel.value, callbackId: view.callback_id, privateMetadata: view.private_metadata };
      if (form.wood_extra) payload.extra = Number(form.wood_extra());
      if (form.vote_target) {
        payload.targetId = form.vote_target();
        if (!payload.targetId) { setStatus("投票先を選んでください", true); return; }
      }
      run(view.title.text, "submit", payload);
    };
    foot.appendChild(close);
    foot.appendChild(submit);
    modal.appendChild(foot);
    overlay.appendChild(modal);
    root.appendChild(overlay);
    submit.focus();
  }

  function renderDebug(d) {
    var summary = document.getElementById("debugSummary");
    document.getElementById("debug").textContent = d ? JSON.stringify(d, null, 2) : "";
    var target = document.getElementById("dTarget");
    var keep = target.value;
    target.innerHTML = '<option value="random">ランダム</option>';
    if (!d) { summary.textContent = "ゲームなし"; return; }
    var g = d.game;
    var today = d.days.filter(function (x) { return x.day === g.currentDay; })[0];
    var html = "<div>第" + g.id + "ゲーム ／ " + g.currentDay + "日目 ／ phase: <strong>" + esc(today ? today.phase : "-") + "</strong>" + (g.status === "finished" ? " ／ 終了: " + esc(g.outcome) : "") + "</div>";
    html += "<div>在庫: 🍖" + d.stock.food + " 💧" + d.stock.water + " 🪵" + d.stock.wood + "（" + d.stock.rafts + "席）</div>";
    html += '<div class="weather">' + d.weather.map(function (w, i) {
      return '<span class="' + (i + 1 === g.currentDay ? "today" : "") + '">' + (i + 1) + ":" + (w.hurricane ? "⛈" : "💧" + w.water) + "</span>";
    }).join("") + "</div>";
    html += '<table class="mini"><tr><th>住人</th><th>状態</th><th>今日</th><th>咬まれた日</th></tr>' + d.players.map(function (p) {
      var st = p.status === "alive" ? "生存" : p.status === "escaped" ? "脱出" : "脱落(" + p.eliminatedDay + "日目)";
      return "<tr><td>" + esc(p.name) + "</td><td>" + st + "</td><td>" + (p.actedToday ? "行動済み" : "") + "</td><td>" + (p.sickDay || "") + "</td></tr>";
    }).join("") + "</table>";
    if (d.votes.length) html += "<div>投票: " + d.votes.map(function (v) { return esc(v.voter) + "→" + esc(v.target); }).join(", ") + "</div>";
    summary.innerHTML = html;
    d.players.filter(function (p) { return p.status === "alive"; }).forEach(function (p) {
      var o = el("option", "", esc(p.name));
      o.value = p.userId;
      target.appendChild(o);
    });
    target.value = keep;
    if (!target.value) target.value = "random";
  }

  function renderUsers(users) {
    var keep = userSel.value;
    userSel.innerHTML = "";
    users.forEach(function (u) {
      var o = el("option", "", esc(u.name) + (u.dummy ? "（ダミー）" : ""));
      o.value = u.id;
      userSel.appendChild(o);
    });
    userSel.value = keep || users[0].id;
    if (!userSel.value) userSel.value = users[0].id;
  }

  function refresh() {
    return api("state?user=" + encodeURIComponent(userSel.value || "U_AOI")).then(function (s) {
      current = s;
      document.getElementById("clock").textContent = s.nowLabel;
      document.getElementById("dayKind").textContent = s.businessDay ? "営業日" : "休業日";
      document.getElementById("nextLabel").textContent = "次の定時: " + s.nextJobLabel;
      renderUsers(s.users);
      renderFeed(s.posts);
      var eph = document.getElementById("ephemerals");
      eph.innerHTML = s.ephemerals.length ? "" : "なし";
      s.ephemerals.forEach(function (e) { eph.appendChild(el("div", "eph", mrkdwn(e.text) + "<small>" + esc(new Date(e.at).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" })) + "</small>")); });
      renderModal(s.modal);
      renderDebug(s.debug);
    }).catch(function (e) { setStatus("状態の取得に失敗: " + e.message, true); });
  }

  userSel.onchange = refresh;
  document.getElementById("next").onclick = function () { run("次の定時へ", "advance", { mode: "next" }); };
  document.getElementById("rerun").onclick = function () { run("同じ時刻で再実行", "advance", { mode: "rerun" }); };
  document.getElementById("jump").onclick = function () {
    var d = document.getElementById("date").value;
    if (!d) { setStatus("日付を選んでください", true); return; }
    run("指定した日時へ", "advance", { mode: "date", date: d, hour: Number(document.getElementById("hour").value) });
  };
  function choice() { return { kind: document.getElementById("dKind").value, extra: Number(document.getElementById("dExtra").value) }; }
  document.getElementById("dAdd").onclick = function () {
    var c = choice();
    c.count = Number(document.getElementById("dCount").value);
    run("ダミーを参加させる", "dummies/add", c);
  };
  document.getElementById("dAct").onclick = function () { run("ダミーを行動させる", "dummies/act", choice()); };
  document.getElementById("dVote").onclick = function () { run("ダミーを投票させる", "dummies/vote", { target: document.getElementById("dTarget").value }); };
  document.getElementById("reset").onclick = function () {
    if (confirm("ゲームとモックのデータをすべて消します。よろしいですか？")) run("初期化", "reset", {});
  };
  refresh();
})();
</script>
</body>
</html>
`;
