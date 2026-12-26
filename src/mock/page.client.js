// モック画面の動き。ブラウザで動く。Worker が /mock/page.js として返す。
(function () {
  "use strict";
  var userSel = document.getElementById("user");
  var feed = document.getElementById("feed");
  var home = document.getElementById("home");
  var homeToggle = document.getElementById("homeToggle");
  var homeOpen = false;
  var homeKey = "";
  var busy = false;
  var postCount = 0;
  var modalKey = "";
  // スレッドを閉じたかどうか。更新のたびに開き直さないよう、投稿の ts ごとに覚えておく
  var closedThreads = {};

  var PHASES = { action: "アクションの受付中", closing: "受付の締め切り", vote: "投票中", tallying: "集計中", closed: "終了" };
  var OUTCOMES = { escaped: "脱出", all_dead: "全滅", hurricane_lost: "嵐で取り残された", no_players: "参加者なし" };
  var TIME_FMT = new Intl.DateTimeFormat("ja-JP", {
    timeZone: "Asia/Tokyo",
    month: "numeric",
    day: "numeric",
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
  });

  function esc(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  // mrkdwn の本文は & < > が実体参照になっている（名前など）。Slack と同じく戻してから HTML 用にエスケープする
  function mrkdwnText(s) {
    var text = s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
    return (
      esc(text)
        // Slack と同じく、* の外側が行の端、空白、半角の記号のときだけ太字にする（全角の文字や記号の隣では * のまま）
        .replace(/(?<![^\s!-/:-@[-`{-~])\*([^*\n]+)\*(?![^\s!-/:-@[-`{-~])/g, "<strong>$1</strong>")
        .replace(/\n/g, "<br>")
    );
  }
  // 実体参照でない < > はリンク。チャンネル（<#ID>）と App Home（<slack://…|文字>）だけを使っている
  function mrkdwn(s) {
    return String(s)
      .split(/(<[^>]+>)/)
      .map(function (part) {
        if (/^<#/.test(part)) return '<a href="#channel" data-open="channel">#hellapagos</a>';
        var link = /^<slack:[^|]+\|(.+)>$/.exec(part);
        return link ? '<a href="#home" data-open="home">' + mrkdwnText(link[1]) + "</a>" : mrkdwnText(part);
      })
      .join("");
  }
  function el(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html !== undefined) e.innerHTML = html;
    return e;
  }
  function userName() {
    var o = userSel.options[userSel.selectedIndex];
    return o ? o.textContent : "";
  }

  function api(path, body) {
    var opts = body === undefined ? {} : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) };
    return fetch("/mock/api/" + path, opts).then(function (r) {
      return r.json().then(function (j) {
        if (!r.ok) throw new Error(j.error || "HTTP " + r.status);
        return j;
      });
    });
  }

  function setStatus(text, kind) {
    var s = document.getElementById("status");
    s.textContent = text;
    s.className = "statusbar" + (kind ? " " + kind : "");
  }

  // 処理中は全部のボタンを止め、時刻を二重に進めたりしないようにする
  function setBusy(on) {
    busy = on;
    document.body.setAttribute("aria-busy", on ? "true" : "false");
    Array.prototype.forEach.call(document.querySelectorAll("button"), function (b) {
      b.disabled = on;
    });
  }

  function run(label, path, body) {
    if (busy) return Promise.resolve();
    setBusy(true);
    setStatus(label + "…", "busy");
    return api(path, body)
      .then(function (res) {
        setStatus(describe(label, res));
      })
      .catch(function (e) {
        setStatus(label + "に失敗しました: " + e.message, "error");
      })
      .then(function () {
        setBusy(false);
        return refresh();
      });
  }

  function describe(label, res) {
    if (res.report) {
      var r = res.report;
      var job = r.job === "morning" ? "朝の処理" : r.job === "evening" ? "夕方の処理" : "定時ではない時刻";
      if (r.holiday) return label + ": " + r.date + " は休業日なので、" + job + "は何もしませんでした";
      return label + ": " + (r.date || "") + " の" + job + "を実行しました";
    }
    if (res.result) {
      var r2 = res.result;
      var text = label + ": " + r2.done + "人が実行";
      if (!r2.done && !r2.skipped.length) return text + "（参加しているダミーがいません）";
      if (!r2.skipped.length) return text;
      return (
        text +
        "。対象外: " +
        r2.skipped
          .map(function (x) {
            return x.count ? x.reason + " " + x.count + "人" : x.reason;
          })
          .join("、")
      );
    }
    return label + ": 完了";
  }

  function renderBlocks(blocks, container, ctx) {
    (blocks || []).forEach(function (b) {
      if (b.type === "header") container.appendChild(el("div", "blk-header", esc(b.text.text)));
      else if (b.type === "section" && b.fields)
        container.appendChild(
          el(
            "div",
            "blk-fields",
            b.fields
              .map(function (f) {
                return "<div>" + mrkdwn(f.text) + "</div>";
              })
              .join(""),
          ),
        );
      else if (b.type === "section") container.appendChild(el("div", "blk-section", mrkdwn(b.text.text)));
      else if (b.type === "context")
        container.appendChild(
          el(
            "div",
            "blk-context",
            b.elements
              .map(function (e) {
                return mrkdwn(e.text);
              })
              .join(" "),
          ),
        );
      else if (b.type === "divider") container.appendChild(el("hr", "blk-divider"));
      else if (b.type === "actions") {
        var row = el("div", "blk-actions");
        b.elements.forEach(function (btn) {
          var x = el("button", btn.style === "danger" ? "danger" : btn.style === "primary" ? "primary" : "", esc(btn.text.text));
          x.onclick = function () {
            // 本物のダイアログの見た目とボタンの文字は再現せず、ブラウザの確認で代える
            if (btn.confirm && !confirm(btn.confirm.title.text + "\n\n" + btn.confirm.text.text)) return;
            run(userName() + "として「" + btn.text.text + "」", "action", {
              userId: userSel.value,
              actionId: btn.action_id,
              value: btn.value,
            });
          };
          row.appendChild(x);
        });
        container.appendChild(row);
      } else if (b.type === "data_table" || b.type === "table") container.appendChild(renderTable(b));
      else if (b.type === "data_visualization") container.appendChild(b.chart.type === "pie" ? renderPie(b) : renderBars(b));
      else if (b.type === "layout")
        b.rows.forEach(function (r) {
          var line = el("div", "blk-layout");
          r.items.forEach(function (item) {
            var cell = el("div", item.width || "standard");
            renderBlocks([item.block], cell, ctx);
            line.appendChild(cell);
          });
          container.appendChild(line);
        });
      else if (b.type === "input" && ctx && ctx.form) {
        renderInput(b, container, ctx.form);
      } else container.appendChild(el("div", "blk-unknown", "未対応のブロック: " + esc(b.type)));
    });
  }

  // 本物の並べ替えとページ送りは再現せず、全部の行を出す
  function renderTable(b) {
    function row(cells, tag) {
      return (
        "<tr>" +
        cells
          .map(function (c) {
            return "<" + tag + ">" + esc(c.text) + "</" + tag + ">";
          })
          .join("") +
        "</tr>"
      );
    }
    return el(
      "div",
      b.type === "table" ? "blk-table plain" : "blk-table",
      '<table class="mini">' +
        (b.caption ? "<caption>" + esc(b.caption) + "</caption>" : "") +
        "<thead>" +
        row(b.rows[0], "th") +
        "</thead><tbody>" +
        b.rows
          .slice(1)
          .map(function (r) {
            return row(r, "td");
          })
          .join("") +
        "</tbody></table>",
    );
  }

  // 本物の目盛りは再現せず、値を確かめやすいように棒の上に数を出す
  function renderBars(b) {
    var series = b.chart.series[0];
    var max = Math.max.apply(
      null,
      series.data.map(function (d) {
        return d.value;
      }),
    );
    return el(
      "div",
      "blk-chart",
      "<strong>" +
        esc(b.title) +
        '</strong><ul class="bars">' +
        series.data
          .map(function (d) {
            var height = max ? (d.value / max) * 100 : 0;
            return '<li><span class="plot">' + d.value + '<i style="height:' + height + '%"></i></span>' + esc(d.label) + "</li>";
          })
          .join("") +
        '</ul><div class="legend"><span><i></i>' +
        esc(series.name) +
        "</span></div>",
    );
  }

  function renderPie(b) {
    var colors = ["#e8692a", "#2a78d6", "#1f9d74"];
    var segments = b.chart.segments;
    var total = segments.reduce(function (sum, s) {
      return sum + s.value;
    }, 0);
    var from = 0;
    var stops = segments.map(function (s, i) {
      var start = from;
      from += (s.value / total) * 100;
      return colors[i % colors.length] + " " + start + "% " + from + "%";
    });
    return el(
      "div",
      "blk-chart",
      "<strong>" +
        esc(b.title) +
        '</strong><div class="pie" style="background:conic-gradient(' +
        stops.join(",") +
        ')"></div><div class="legend">' +
        segments
          .map(function (s, i) {
            return '<span><i style="background:' + colors[i % colors.length] + '"></i>' + esc(s.label) + "</span>";
          })
          .join("") +
        "</div>",
    );
  }

  function renderInput(b, container, form) {
    var id = "in-" + b.block_id;
    var elem = b.element;
    if (elem.type === "radio_buttons") {
      var group = el("div");
      group.setAttribute("role", "radiogroup");
      group.setAttribute("aria-labelledby", id);
      container.appendChild(el("div", "input-label", esc(b.label.text))).id = id;
      elem.options.forEach(function (o) {
        var checked = elem.initial_option && elem.initial_option.value === o.value ? " checked" : "";
        group.appendChild(
          el(
            "label",
            "opt",
            '<input type="radio" name="' + esc(b.block_id) + '" value="' + esc(o.value) + '"' + checked + "> " + esc(o.text.text),
          ),
        );
      });
      container.appendChild(group);
      form[b.block_id] = function () {
        var c = group.querySelector("input:checked");
        return c ? c.value : null;
      };
    } else if (elem.type === "static_select") {
      var label = el("label", "input-label", esc(b.label.text));
      label.htmlFor = id;
      container.appendChild(label);
      var sel = el("select");
      sel.id = id;
      sel.appendChild(el("option", "", esc(elem.placeholder ? elem.placeholder.text : "選ぶ")));
      sel.firstChild.value = "";
      elem.options.forEach(function (o) {
        var opt = el("option", "", esc(o.text.text));
        opt.value = o.value;
        if (elem.initial_option && elem.initial_option.value === o.value) opt.selected = true;
        sel.appendChild(opt);
      });
      container.appendChild(sel);
      form[b.block_id] = function () {
        return sel.value || null;
      };
    } else container.appendChild(el("div", "blk-unknown", "未対応の入力: " + esc(elem.type)));
  }

  function renderMeta(p) {
    var html = '<span class="who">hellapagos</span><span class="app">アプリ</span>';
    if (p.at) html += '<time datetime="' + esc(p.at) + '">' + esc(TIME_FMT.format(new Date(p.at))) + "</time>";
    if (p.edited) html += '<span class="edited">（編集済み）</span>';
    return el("div", "meta", html);
  }

  function renderFeed(posts) {
    // 一番下を見ていたとき、または投稿が増えたときだけ、一番下までスクロールする
    var atBottom = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 40;
    var grew = posts.length > postCount;
    postCount = posts.length;
    feed.innerHTML = "";
    if (!posts.length) {
      feed.appendChild(
        el("p", "empty", "まだ投稿はありません。ヘッダーの「次の定時へ進む」で朝 9:00 の処理を動かすと、ゲームが始まります。"),
      );
      return;
    }
    posts.forEach(function (p) {
      var post = el("article", "post" + (p.ephemeral ? " ephemeral" : ""));
      post.appendChild(el("div", "avatar", "島"));
      post.firstChild.setAttribute("aria-hidden", "true");
      var body = el("div");
      // Slack と同じく、本人だけのメッセージは名前の上に断り書きを出す
      if (p.ephemeral) body.appendChild(el("div", "only-you", esc(userName()) + "だけに表示されています"));
      body.appendChild(renderMeta(p));
      if (p.blocks) renderBlocks(p.blocks, body);
      else body.appendChild(el("div", "blk-section", mrkdwn(p.text)));
      if (p.replies.length) {
        var t = el("details", "thread");
        t.open = !closedThreads[p.ts];
        t.ontoggle = function () {
          closedThreads[p.ts] = !t.open;
        };
        t.appendChild(el("summary", "", "スレッド " + p.replies.length + "件"));
        p.replies.forEach(function (r) {
          t.appendChild(el("div", "reply", mrkdwn(r.text)));
        });
        body.appendChild(t);
      }
      post.appendChild(body);
      feed.appendChild(post);
    });
    if (atBottom || grew) feed.scrollTop = feed.scrollHeight;
  }

  function showHome(open) {
    homeOpen = open;
    feed.hidden = open;
    home.hidden = !open;
    document.getElementById("channelName").textContent = open ? "App Home" : "# hellapagos";
    homeToggle.textContent = open ? "チャンネルに戻る" : "App Home を開く";
  }
  function openHome() {
    showHome(true);
    return run(userName() + "として App Home を開く", "home", { userId: userSel.value });
  }
  function renderHome(view) {
    // 中身が変わらない限り作り直さない（スクロールの位置とフォーカスを保つため）
    var key = view ? userSel.value + JSON.stringify(view) : "";
    if (key === homeKey) return;
    homeKey = key;
    home.innerHTML = "";
    home.scrollTop = 0;
    if (view) renderBlocks(view.blocks, home);
  }

  function closeModal() {
    run("モーダルを閉じる", "close-modal", { userId: userSel.value });
  }

  function renderModal(view) {
    // 中身が変わらない限り作り直さない（選んでいる値とフォーカスを保つため）
    var key = view ? userSel.value + JSON.stringify(view) : "";
    if (key === modalKey) return;
    modalKey = key;
    var root = document.getElementById("modalRoot");
    root.innerHTML = "";
    if (!view) return;
    var form = {};
    var overlay = el("div", "overlay slack");
    var modal = el("div", "modal");
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    modal.setAttribute("aria-labelledby", "modalTitle");
    var title = el("h2", "", esc(view.title.text));
    title.id = "modalTitle";
    modal.appendChild(title);
    var body = el("div", "body");
    renderBlocks(view.blocks, body, { form: form });
    modal.appendChild(body);
    var foot = el("footer");
    var close = el("button", "", esc(view.close ? view.close.text : "閉じる"));
    close.onclick = closeModal;
    foot.appendChild(close);
    var submit = el("button", "primary", view.submit ? esc(view.submit.text) : "");
    submit.onclick = function () {
      var payload = { userId: userSel.value, callbackId: view.callback_id, privateMetadata: view.private_metadata };
      if (form.wood_extra) payload.extra = Number(form.wood_extra());
      if (form.vote_target) {
        payload.targetId = form.vote_target();
        if (!payload.targetId) {
          setStatus("投票先を選んでください", "error");
          return;
        }
      }
      run(userName() + "として「" + view.title.text + "」を送信", "submit", payload);
    };
    // 読むだけのモーダルには、送信ボタンがない
    if (view.submit) foot.appendChild(submit);
    modal.appendChild(foot);
    // Esc で閉じ、Tab でモーダルの外に出ないようにする
    modal.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        e.preventDefault();
        closeModal();
        return;
      }
      if (e.key !== "Tab") return;
      var items = modal.querySelectorAll("button, select, input");
      var first = items[0],
        last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    });
    overlay.appendChild(modal);
    root.appendChild(overlay);
    (body.querySelector("input, select") || (view.submit ? submit : close)).focus();
  }

  function renderDebug(d) {
    var summary = document.getElementById("debugSummary");
    document.getElementById("debug").textContent = d ? JSON.stringify(d, null, 2) : "";
    var target = document.getElementById("dTarget");
    var keep = target.value;
    target.innerHTML = '<option value="random">ランダム</option>';
    if (!d) {
      summary.className = "note";
      summary.textContent = "ゲームはまだ始まっていません";
      return;
    }
    summary.className = "";
    var g = d.game;
    var today = d.days.filter(function (x) {
      return x.day === g.currentDay;
    })[0];
    var phase = today ? today.phase : "";
    var html = '<dl class="facts">';
    html += "<dt>ゲーム</dt><dd>第" + g.id + "ゲーム " + g.currentDay + "日目</dd>";
    html += "<dt>段階</dt><dd>" + esc(PHASES[phase] || "-") + (phase ? " <code>" + esc(phase) + "</code>" : "") + "</dd>";
    if (g.status === "finished")
      html += "<dt>結果</dt><dd>" + esc(OUTCOMES[g.outcome] || g.outcome) + " <code>" + esc(g.outcome) + "</code></dd>";
    html += "<dt>在庫</dt><dd>🐟" + d.stock.food + " 💧" + d.stock.water + " 🪵" + d.stock.wood + "（いかだ " + d.stock.rafts + "席）</dd>";
    html +=
      '<dt>天気</dt><dd><ol class="weather" aria-label="日ごとの天気">' +
      d.weather
        .map(function (w, i) {
          var current = i + 1 === g.currentDay ? ' aria-current="date"' : "";
          return "<li" + current + "><b>" + (i + 1) + "</b>" + (w.hurricane ? "⛈" : "💧" + w.water) + "</li>";
        })
        .join("") +
      "</ol></dd>";
    if (d.votes.length)
      html +=
        "<dt>投票</dt><dd>" +
        d.votes
          .map(function (v) {
            return esc(v.voter) + "→" + esc(v.target);
          })
          .join("、") +
        "</dd>";
    html += "</dl>";
    html +=
      '<table class="mini"><thead><tr><th scope="col">参加者</th><th scope="col">状態</th><th scope="col">今日</th><th scope="col">咬まれた日</th></tr></thead><tbody>' +
      d.players
        .map(function (p) {
          var st = p.status === "alive" ? "生存" : p.status === "escaped" ? "脱出" : "脱落（" + p.eliminatedDay + "日目）";
          return (
            "<tr><td>" +
            esc(p.name) +
            "</td><td>" +
            st +
            "</td><td>" +
            (p.actedToday ? "アクション済み" : "") +
            "</td><td>" +
            p.bittenDays
              .map(function (d) {
                return d + "日目";
              })
              .join("、") +
            "</td></tr>"
          );
        })
        .join("") +
      "</tbody></table>";
    summary.innerHTML = html;
    d.players
      .filter(function (p) {
        return p.status === "alive";
      })
      .forEach(function (p) {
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
    userSel.value = keep;
    if (!userSel.value) userSel.value = users[0].id;
  }

  function refresh() {
    return api("state?user=" + encodeURIComponent(userSel.value || "U_AOI"))
      .then(function (s) {
        document.getElementById("clock").textContent = s.nowLabel;
        document.getElementById("dayKind").textContent = s.businessDay ? "営業日" : "休業日";
        document.getElementById("nextLabel").textContent = s.nextJobLabel;
        renderUsers(s.users);
        renderFeed(s.posts);
        renderHome(s.home);
        renderModal(s.modal);
        renderDebug(s.debug);
      })
      .catch(function (e) {
        setStatus("状態の取得に失敗しました: " + e.message, "error");
      });
  }

  function syncExtra() {
    document.getElementById("dExtraField").hidden = document.getElementById("dKind").value !== "wood";
  }
  function choice() {
    return { kind: document.getElementById("dKind").value, extra: Number(document.getElementById("dExtra").value) };
  }

  userSel.onchange = function () {
    closedThreads = {};
    postCount = 0;
    if (homeOpen) openHome();
    else refresh();
  };
  homeToggle.onclick = function () {
    if (homeOpen) showHome(false);
    else openHome();
  };
  document.addEventListener("click", function (e) {
    var link = e.target.closest("[data-open]");
    if (!link) return;
    e.preventDefault();
    if (link.getAttribute("data-open") === "home") openHome();
    else showHome(false);
  });
  document.getElementById("dKind").onchange = syncExtra;
  document.getElementById("next").onclick = function () {
    run("次の定時へ進む", "advance", { mode: "next" });
  };
  document.getElementById("rerun").onclick = function () {
    run("同じ時刻で再実行", "advance", { mode: "rerun" });
  };
  document.getElementById("jump").onclick = function () {
    var d = document.getElementById("date").value;
    if (!d) {
      setStatus("進む先の日付を選んでください", "error");
      return;
    }
    document.getElementById("jumpBox").open = false;
    run("指定した日時へ進む", "advance", { mode: "date", date: d, hour: Number(document.getElementById("hour").value) });
  };
  document.getElementById("dAdd").onclick = function () {
    var c = choice();
    c.count = Number(document.getElementById("dCount").value);
    run("ダミーを参加させる", "dummies/add", c);
  };
  document.getElementById("dAct").onclick = function () {
    run("ダミーにアクションさせる", "dummies/act", choice());
  };
  document.getElementById("dVote").onclick = function () {
    run("ダミーに投票させる", "dummies/vote", { target: document.getElementById("dTarget").value });
  };
  document.getElementById("reset").onclick = function () {
    if (confirm("ゲームとモックのデータをすべて消し、第1ゲームから始められる状態に戻します。よろしいですか？")) run("初期化", "reset", {});
  };
  syncExtra();
  refresh();
})();
