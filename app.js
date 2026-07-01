import { initializeApp } from "https://www.gstatic.com/firebasejs/12.15.0/firebase-app.js";
import {
  getFirestore,
  collection,
  doc,
  setDoc,
  updateDoc,
  onSnapshot,
  query,
  orderBy,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/12.15.0/firebase-firestore.js";
import {
  getStorage,
  ref,
  uploadBytes,
  getDownloadURL,
} from "https://www.gstatic.com/firebasejs/12.15.0/firebase-storage.js";

const firebaseConfig = {
  apiKey: "AIzaSyBmnDiLQTZrrGpRRPOSNbdPoCC-HpAU_qo",
  authDomain: "seonju-dashboard.firebaseapp.com",
  projectId: "seonju-dashboard",
  storageBucket: "seonju-dashboard.firebasestorage.app",
  messagingSenderId: "588901041881",
  appId: "1:588901041881:web:e7e25e7fbad7952ebfe0c8",
};
const firebaseApp = initializeApp(firebaseConfig);
const db = getFirestore(firebaseApp);
const storage = getStorage(firebaseApp);

(function () {
  "use strict";

  // ===================== 상수 =====================
  const STATUS = {
    unassigned: {
      label: "미배정",
      color: "#475569",
      bg: "#eef1f5",
      dot: "#64748b",
    },
    assigned: {
      label: "배정완료",
      color: "#1d4ed8",
      bg: "#eaf1ff",
      dot: "#2563eb",
    },
    inprogress: {
      label: "조치중",
      color: "#6d28d9",
      bg: "#f3efff",
      dot: "#7c3aed",
    },
    pending: {
      label: "승인대기",
      color: "#b45309",
      bg: "#fff5e6",
      dot: "#e08a0b",
    },
    done: { label: "완료", color: "#15803d", bg: "#e9f8ee", dot: "#16a34a" },
    rejected: {
      label: "반려",
      color: "#b91c1c",
      bg: "#fdecec",
      dot: "#dc2626",
    },
  };
  const ROLES = {
    worker: { label: "현장 작업자", home: "register" },
    manager: { label: "현장 책임자", home: "dashboard" },
    approver: { label: "승인자", home: "dashboard" },
  };
  const PRIO = {
    high: { label: "긴급", color: "#dc2626", bg: "#fdecec" },
    mid: { label: "보통", color: "#b45309", bg: "#fff5e6" },
    low: { label: "낮음", color: "#475569", bg: "#eef1f5" },
  };

  // ===================== 유틸 =====================
  function pad(n) {
    return String(n).padStart(2, "0");
  }
  function formatNow(d) {
    d = d || new Date();
    return (
      pad(d.getMonth() + 1) +
      "." +
      pad(d.getDate()) +
      " " +
      pad(d.getHours()) +
      ":" +
      pad(d.getMinutes())
    );
  }
  function formatDateOnly(d) {
    return pad(d.getMonth() + 1) + "." + pad(d.getDate());
  }
  function addDays(d, n) {
    const r = new Date(d);
    r.setDate(r.getDate() + n);
    return r;
  }
  function todayKorean(d) {
    d = d || new Date();
    const days = ["일", "월", "화", "수", "목", "금", "토"];
    return (
      d.getMonth() + 1 + "월 " + d.getDate() + "일 " + days[d.getDay()] + "요일"
    );
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
  }

  // ===================== 상태 =====================
  const state = {
    screen: "login",
    role: null,
    selectedId: null,
    sheet: null,
    filter: "all",
    toast: null,
    form: {
      title: "",
      hull: "H2390",
      zone: "",
      owner: "대한해운",
      priority: "mid",
    },
    assign: {
      to: "박책임",
      due: formatDateOnly(addDays(new Date(), 3)),
      priority: "mid",
    },
    actionComment: "",
    rejectMode: false,
    rejectReason: "",
    images: {},
    punches: [],
  };

  let toastTimer = null;
  const appEl = document.getElementById("app");
  const fileInput = document.getElementById("file-input");
  let currentSlotId = null;

  fileInput.addEventListener("change", function () {
    const f = fileInput.files && fileInput.files[0];
    fileInput.value = "";
    if (!f || !currentSlotId) return;
    readImageFile(f, currentSlotId);
  });

  // ===================== Firestore 연동 =====================
  const punchesQuery = query(
    collection(db, "punches"),
    orderBy("createdAt", "desc"),
  );
  onSnapshot(
    punchesQuery,
    (snap) => {
      state.punches = snap.docs.map((d) => d.data());
      render();
    },
    (err) => {
      console.error("지적 목록을 불러오지 못했습니다", err);
      App.toast("데이터를 불러오지 못했습니다. Firestore 연결을 확인하세요");
    },
  );

  // ===================== 이미지 업로드 (Firebase Storage) =====================
  const pendingUploads = {};

  function readImageFile(file, slotId) {
    if (!/^image\//.test(file.type)) return;
    const reader = new FileReader();
    reader.onload = () => {
      state.images[slotId] = reader.result;
      render();
    };
    reader.readAsDataURL(file);
    uploadImage(file, slotId);
  }

  function uploadImage(file, slotId) {
    const [punchId, field] = slotId.split(":");
    const path = `punches/${punchId}/${field}-${Date.now()}-${file.name}`;
    const task = uploadBytes(ref(storage, path), file)
      .then((snap) => getDownloadURL(snap.ref))
      .then((url) => {
        state.images[slotId] = url;
        render();
        if (punchId !== "new") {
          return updateDoc(doc(db, "punches", punchId), {
            [`images.${field}`]: url,
          });
        }
      })
      .catch((e) => {
        console.error("이미지 업로드 실패", e);
        App.toast("이미지 업로드에 실패했습니다");
      });
    pendingUploads[slotId] = task;
    return task;
  }

  // ===================== 파생 데이터 =====================
  function counts() {
    const p = state.punches;
    const c = (f) => p.filter(f).length;
    return {
      all: p.length,
      unassigned: c((x) => x.status === "unassigned"),
      inprogress: c(
        (x) => x.status === "assigned" || x.status === "inprogress",
      ),
      pending: c((x) => x.status === "pending"),
      done: c((x) => x.status === "done"),
      overdue: c((x) => x.overdue),
      rejected: c((x) => x.status === "rejected"),
    };
  }

  function matchesFilter(p) {
    const f = state.filter;
    if (f === "all") return true;
    if (f === "inprogress")
      return p.status === "assigned" || p.status === "inprogress";
    if (f === "overdue") return p.overdue;
    return p.status === f;
  }

  function findPunch(id) {
    return state.punches.find((p) => p.id === id);
  }

  function detailView() {
    const dp = state.selectedId ? findPunch(state.selectedId) : null;
    if (!dp) return null;
    const m = STATUS[dp.status],
      pr = PRIO[dp.priority];
    const canAssign = state.role === "approver" && dp.status === "unassigned";
    const canApprove = state.role === "approver" && dp.status === "pending";
    const canAct =
      state.role === "manager" &&
      (dp.status === "assigned" || dp.status === "inprogress");
    const nextMap = {
      unassigned: "다음: 승인자 배정 대기",
      assigned: "다음: 책임자 조치 진행",
      inprogress: "다음: 조치 완료 보고",
      pending: "다음: 승인자 검토 대기",
    };
    return {
      dp,
      m,
      pr,
      canAssign,
      canApprove,
      canAct,
      noAction: !canAssign && !canApprove && !canAct,
      noActionMsg:
        dp.status === "done"
          ? "완료된 지적입니다"
          : dp.status === "rejected"
            ? "반려 후 재작업 대기 중입니다"
            : "현재 역할에서 가능한 작업이 없습니다",
      showNext: !!nextMap[dp.status],
      nextLabel: nextMap[dp.status] || "",
    };
  }

  // ===================== 이미지 슬롯 =====================
  function imgSlotHTML(id, extraClass, placeholder, fallbackUrl) {
    const url = state.images[id] || fallbackUrl || "";
    return `
    <div class="img-slot ${extraClass || ""} ${url ? "filled" : ""}" data-slot-id="${id}"
      onclick="App.pickImage('${id}')"
      ondragover="App.onDragOver(event,this)"
      ondragleave="App.onDragLeave(event,this)"
      ondrop="App.onDrop(event,'${id}')">
      <div class="img-slot-empty">${esc(placeholder)}</div>
      ${url ? `<img src="${url}" alt="">` : ""}
      <button type="button" class="img-slot-remove" onclick="event.stopPropagation();App.removeImage('${id}')">✕</button>
    </div>`;
  }

  // ===================== 화면 렌더 =====================
  function renderLogin() {
    return `
    <div class="login-screen">
      <div class="login-box">
        <div class="login-brand">
          <div class="login-brand-mark"><span></span></div>
          <span class="login-brand-text">SHIPYARD · QC TRACKER</span>
        </div>
        <h1 class="login-title">선주 지적<br>관리 시스템</h1>
        <p class="login-sub">코딩알려주는 누나가 vercel 배포하는 방법을 <br>알려줍니다</p>
        <div class="login-hint">역할을 선택해 시작하세요</div>
        <div class="role-list">
          <button class="role-btn" onclick="App.login('worker')">
            <div class="role-icon worker">작</div>
            <div class="role-text"><div class="role-name">현장 작업자</div><div class="role-desc">지적 발견 · 사진 등록 (모바일)</div></div>
            <div class="role-arrow">›</div>
          </button>
          <button class="role-btn" onclick="App.login('manager')">
            <div class="role-icon manager">책</div>
            <div class="role-text"><div class="role-name">현장 책임자</div><div class="role-desc">배정 확인 · 조치 보고 (모바일/태블릿)</div></div>
            <div class="role-arrow">›</div>
          </button>
          <button class="role-btn" onclick="App.login('approver')">
            <div class="role-icon approver">승</div>
            <div class="role-text"><div class="role-name">승인자</div><div class="role-desc">대시보드 · 배정 · 승인 (데스크탑)</div></div>
            <div class="role-arrow">›</div>
          </button>
        </div>
      </div>
    </div>`;
  }

  function renderDashboard() {
    const cnt = counts();
    const rows = state.punches.filter(matchesFilter);
    const chipDefs = [
      ["all", "전체"],
      ["unassigned", "미배정"],
      ["inprogress", "진행중"],
      ["pending", "승인대기"],
      ["done", "완료"],
    ];
    const chipsHtml = chipDefs
      .map(([k, l]) => {
        const active = state.filter === k;
        return `<button class="chip ${active ? "active" : ""}" onclick="App.setFilter('${k}')">${l}</button>`;
      })
      .join("");

    const rowsHtml = rows.length
      ? rows
          .map((p) => {
            const m = STATUS[p.status],
              pr = PRIO[p.priority];
            return `
      <button class="punch-row" onclick="App.openDetail('${p.id}')">
        <span class="badge" style="background:${m.bg};color:${m.color}"><span class="dot" style="background:${m.dot}"></span>${m.label}</span>
        <div class="punch-mid">
          <div class="punch-topline"><span class="punch-id">${p.id}</span><span class="prio-tag" style="background:${pr.bg};color:${pr.color}">${pr.label}</span></div>
          <div class="punch-title">${esc(p.title)}</div>
          <div class="punch-meta">${esc(p.hull)} · ${esc(p.zone)} · ${esc(p.owner)}</div>
        </div>
        <div class="punch-right">
          <div class="punch-assignee">${esc(p.assignee || "미지정")}</div>
          <div class="punch-due" style="color:${p.overdue ? "#dc2626" : "#8b8499"}">기한 ${esc(p.due || "-")}</div>
        </div>
      </button>`;
          })
          .join("")
      : `<div class="empty-row">해당하는 지적이 없습니다</div>`;

    const roleLabel = state.role ? ROLES[state.role].label : "";

    return `
    <div class="dashboard-screen">
      <div class="appbar">
        <div class="appbar-inner">
          <div class="appbar-mark"><span></span></div>
          <span class="appbar-title">선주 지적 관리</span>
          <span class="appbar-role">${roleLabel}</span>
          <div class="appbar-right">
            <button class="btn-register" onclick="App.go('register')"><span class="plus">+</span>지적 등록</button>
            <div class="appbar-notif">알림<span class="dot"></span></div>
            <button class="btn-plain" onclick="App.logout()">로그아웃</button>
          </div>
        </div>
      </div>
      <div class="dash-body">
        <div style="margin-bottom:24px">
          <div class="dash-hero-date">${todayKorean()}</div>
          <h2 class="dash-hero-title">오늘 처리할 지적 현황</h2>
        </div>
        <div class="summary-grid">
          <button class="summary-card" onclick="App.setFilter('all')"><div class="summary-bar" style="background:#7c3aed"></div><div class="summary-label">전체</div><div class="summary-value">${cnt.all}</div></button>
          <button class="summary-card" onclick="App.setFilter('unassigned')"><div class="summary-bar" style="background:#64748b"></div><div class="summary-label">미배정</div><div class="summary-value" style="color:#475569">${cnt.unassigned}</div></button>
          <button class="summary-card" onclick="App.setFilter('inprogress')"><div class="summary-bar" style="background:#2563eb"></div><div class="summary-label">진행중</div><div class="summary-value" style="color:#1d4ed8">${cnt.inprogress}</div></button>
          <button class="summary-card" onclick="App.setFilter('pending')"><div class="summary-bar" style="background:#e08a0b"></div><div class="summary-label">승인대기</div><div class="summary-value" style="color:#b45309">${cnt.pending}</div></button>
          <button class="summary-card" onclick="App.setFilter('done')"><div class="summary-bar" style="background:#16a34a"></div><div class="summary-label">완료</div><div class="summary-value" style="color:#15803d">${cnt.done}</div></button>
        </div>
        <div class="alert-strip">
          <button class="alert-chip overdue" onclick="App.setFilter('overdue')"><span class="alert-dot"></span><span class="alert-strong">지연 ${cnt.overdue}건</span><span class="alert-sub">처리 기한 초과 · 즉시 확인 필요</span></button>
          <button class="alert-chip rejected" onclick="App.setFilter('rejected')"><span class="alert-dot"></span><span class="alert-strong">반려 ${cnt.rejected}건</span><span class="alert-sub">재작업 진행중</span></button>
        </div>
        <div class="list-head">
          <h3>지적 목록</h3>
          <div class="chip-row">${chipsHtml}</div>
        </div>
        <div class="punch-table">${rowsHtml}</div>
      </div>
    </div>`;
  }

  function renderRegister() {
    const f = state.form;
    const prioHtml = ["high", "mid", "low"]
      .map((k) => {
        const active = f.priority === k,
          c = PRIO[k];
        const style = active
          ? `border-color:${c.color};background:${c.bg};color:${c.color}`
          : "";
        return `<button class="prio-pick" style="${style}" onclick="App.setFormPriority('${k}')">${PRIO[k].label}</button>`;
      })
      .join("");

    return `
    <div class="mobile-page">
      <div class="mobile-card">
        <div class="mobile-topbar">
          <button class="btn-nav" onclick="App.goBackHome()">‹</button>
          <span class="topbar-title">지적 등록</span>
          <button class="btn-plain topbar-spacer" onclick="App.logout()">나가기</button>
        </div>
        <div class="reg-body">
          <label class="field-block">
            <div class="field-label">지적 내용 <span class="req">*</span></div>
            <textarea class="text-area" style="height:92px" placeholder="예) 좌현 발라스트 탱크 도장 박리 발생" oninput="App.onTitle(this.value)">${esc(f.title)}</textarea>
          </label>
          <div class="field-grid2">
            <label class="field-block"><div class="field-label">호선</div><input class="text-input" value="${esc(f.hull)}" oninput="App.onHull(this.value)"></label>
            <label class="field-block"><div class="field-label">구역</div><input class="text-input" placeholder="BLOCK 3 · 좌현" value="${esc(f.zone)}" oninput="App.onZone(this.value)"></label>
          </div>
          <label class="field-block"><div class="field-label">선주사</div><input class="text-input" value="${esc(f.owner)}" oninput="App.onOwner(this.value)"></label>
          <div>
            <div class="field-label">우선순위</div>
            <div class="prio-pick-row">${prioHtml}</div>
          </div>
        </div>
        <div class="sticky-cta">
          <button class="btn-cta purple" onclick="App.submitRegister()">등록하기</button>
        </div>
      </div>
    </div>`;
  }

  function renderDetail() {
    const dv = detailView();
    if (!dv) {
      state.screen = state.role ? ROLES[state.role].home : "login";
      return renderDashboard();
    }
    const {
      dp,
      m,
      pr,
      canAssign,
      canApprove,
      canAct,
      noAction,
      noActionMsg,
      showNext,
      nextLabel,
    } = dv;

    const timelineHtml = dp.timeline
      .map((t, i) => {
        const sm = STATUS[t.statusKey];
        const notLast = i < dp.timeline.length - 1;
        return `
      <div class="timeline-item">
        <div class="timeline-rail">
          ${notLast ? '<div class="timeline-line"></div>' : ""}
          <div class="timeline-dot" style="background:${sm.dot};box-shadow:0 0 0 3px ${sm.bg}"></div>
        </div>
        <div class="timeline-body">
          <div class="timeline-label">${esc(t.label)}</div>
          <div class="timeline-who">${esc(t.who)} · ${esc(t.time)}</div>
        </div>
      </div>`;
      })
      .join("");

    const nextHtml = showNext
      ? `
      <div class="timeline-next">
        <div class="rail-dashed"><span></span></div>
        <div class="timeline-next-label">${esc(nextLabel)}</div>
      </div>`
      : "";

    let actionHtml = "";
    if (canAssign)
      actionHtml = `<button class="btn-cta blue" onclick="App.openAssign()">담당자 배정하기</button>`;
    else if (canAct)
      actionHtml = `<button class="btn-cta purple" onclick="App.openAction()">조치 완료 등록</button>`;
    else if (canApprove)
      actionHtml = `<button class="btn-cta amber" onclick="App.go('approval')">승인 검토하기</button>`;
    else if (noAction)
      actionHtml = `<div class="no-action-msg">${esc(noActionMsg)}</div>`;

    return `
    <div class="mobile-page">
      <div class="mobile-card wide">
        <div class="mobile-topbar">
          <button class="btn-nav" onclick="App.goBackHome()">‹</button>
          <span class="topbar-title mono">${dp.id}</span>
          <div class="topbar-spacer" style="display:flex;align-items:center;gap:10px">
            <span class="badge" style="height:32px;padding:0 15px;gap:8px;background:${m.bg};color:${m.color}"><span class="dot" style="width:8px;height:8px;background:${m.dot}"></span>${m.label}</span>
            <button class="btn-plain" onclick="App.logout()">나가기</button>
          </div>
        </div>
        <div class="detail-body">
          <div class="detail-toprow">
            <span class="prio-tag" style="background:${pr.bg};color:${pr.color}">${pr.label}</span>
            <span class="detail-created">등록 ${esc(dp.created)}</span>
          </div>
          <h2 class="detail-title">${esc(dp.title)}</h2>
          <div class="gallery-grid">
            ${imgSlotHTML(dp.id + ":main", "gallery-main rounded-14", "현장 사진", dp.images && dp.images.main)}
            <div class="gallery-sub-col">
              ${imgSlotHTML(dp.id + ":photo2", "gallery-sub rounded-14", "사진", dp.images && dp.images.photo2)}
              ${imgSlotHTML(dp.id + ":photo3", "gallery-sub rounded-14", "사진", dp.images && dp.images.photo3)}
            </div>
          </div>
          <div class="meta-grid">
            <div class="meta-cell"><div class="meta-label">호선 / 구역</div><div class="meta-value">${esc(dp.hull)} · ${esc(dp.zone)}</div></div>
            <div class="meta-cell"><div class="meta-label">선주사</div><div class="meta-value">${esc(dp.owner)}</div></div>
            <div class="meta-cell"><div class="meta-label">담당 책임자</div><div class="meta-value">${esc(dp.assignee || "미지정")}</div></div>
            <div class="meta-cell"><div class="meta-label">처리 기한</div><div class="meta-value" style="color:${dp.overdue ? "#dc2626" : "#1a1626"}">${esc(dp.due || "미지정")}</div></div>
          </div>
          <div class="timeline-title">처리 이력</div>
          <div class="timeline-wrap">
            ${timelineHtml}
            ${nextHtml}
          </div>
        </div>
        <div class="sticky-cta">${actionHtml}</div>
      </div>
    </div>`;
  }

  function renderApproval() {
    const dv = detailView();
    if (!dv) {
      state.screen = state.role ? ROLES[state.role].home : "login";
      return renderDashboard();
    }
    const { dp, m, pr } = dv;
    const rejectHtml = state.rejectMode
      ? `<textarea class="reject-textarea" placeholder="반려 사유를 입력하세요 (예: 시공 범위 부족, 도장 두께 미달 등)" oninput="App.onRejectReason(this.value)">${esc(state.rejectReason)}</textarea>`
      : "";
    const rejectBtnLabel = state.rejectMode ? "반려 확정" : "반려";

    return `
    <div class="approval-screen">
      <div class="appbar">
        <div class="appbar-inner narrow">
          <button class="btn-back" onclick="App.go('detail')">‹</button>
          <span class="appbar-title">승인 검토</span>
          <span class="appbar-punchid">${dp.id}</span>
          <button class="btn-plain" style="margin-left:auto" onclick="App.logout()">로그아웃</button>
        </div>
      </div>
      <div class="approval-body">
        <div class="detail-toprow">
          <span class="prio-tag" style="background:${pr.bg};color:${pr.color}">${pr.label}</span>
          <span class="badge" style="background:${m.bg};color:${m.color}"><span class="dot" style="background:${m.dot}"></span>${m.label}</span>
        </div>
        <h2 class="approval-headline">${esc(dp.title)}</h2>
        <div class="approval-sub">${esc(dp.hull)} · ${esc(dp.zone)} · ${esc(dp.owner)} · 담당 ${esc(dp.assignee || "미지정")}</div>
        <div class="photo-compare">
          <div class="photo-panel">
            <div class="photo-panel-head"><span class="dot" style="width:8px;height:8px;border-radius:50%;background:#64748b"></span><span class="label">조치 전</span></div>
            ${imgSlotHTML(dp.id + ":main", "", "조치 전 사진", dp.images && dp.images.main)}
          </div>
          <div class="photo-panel after">
            <div class="photo-panel-head"><span class="dot" style="width:8px;height:8px;border-radius:50%;background:#16a34a"></span><span class="label" style="color:#15803d">조치 후</span></div>
            ${imgSlotHTML(dp.id + ":after", "", "조치 후 사진", dp.images && dp.images.after)}
          </div>
        </div>
        <div class="review-card">
          <div class="review-title">검토 결과</div>
          <div class="review-sub">조치 결과를 검토하고 승인 또는 반려하세요. 반려 시 사유가 담당자에게 전달됩니다.</div>
          ${rejectHtml}
          <div class="review-actions">
            <button class="btn-approve" onclick="App.doApprove()">승인 (완료 처리)</button>
            <button class="btn-reject" onclick="App.doReject()">${rejectBtnLabel}</button>
          </div>
        </div>
      </div>
    </div>`;
  }

  function renderAssignSheet() {
    const a = state.assign;
    const assigneeHtml = ["박책임", "최책임", "정책임"]
      .map((n) => {
        const active = a.to === n;
        return `<button class="pick-chip ${active ? "active" : ""}" onclick="App.setAssignee('${n}')">${n}</button>`;
      })
      .join("");
    const prioHtml = ["high", "mid", "low"]
      .map((k) => {
        const active = a.priority === k,
          c = PRIO[k];
        const style = active
          ? `border-color:${c.color};background:${c.bg};color:${c.color}`
          : "";
        return `<button class="assign-prio-btn" style="${style}" onclick="App.setAssignPriority('${k}')">${PRIO[k].label}</button>`;
      })
      .join("");

    return `
    <div class="sheet-backdrop" onclick="App.closeSheet()">
      <div class="sheet" onclick="event.stopPropagation()">
        <div class="sheet-grabber"></div>
        <div class="sheet-title">담당자 배정</div>
        <div class="field-label">담당 책임자</div>
        <div class="pick-row">${assigneeHtml}</div>
        <div class="sheet-grid2">
          <label><div class="field-label">처리 기한</div><input class="text-input" value="${esc(a.due)}" oninput="App.onAssignDue(this.value)"></label>
          <div><div class="field-label">우선순위</div><div class="assign-prio-row">${prioHtml}</div></div>
        </div>
        <button class="btn-cta blue" onclick="App.confirmAssign()">배정 확정</button>
      </div>
    </div>`;
  }

  function renderActionSheet() {
    const dp = state.selectedId ? findPunch(state.selectedId) : null;
    return `
    <div class="sheet-backdrop" onclick="App.closeSheet()">
      <div class="sheet" onclick="event.stopPropagation()">
        <div class="sheet-grabber"></div>
        <div class="sheet-title tight">조치 완료 등록</div>
        <div class="sheet-sub">조치 결과 사진과 코멘트를 등록하면 승인 대기 상태로 전환됩니다.</div>
        ${imgSlotHTML(state.selectedId + ":after", "action-photo-slot rounded-14", "📷 조치 후 사진 첨부", dp && dp.images && dp.images.after)}
        <textarea class="text-area" style="height:80px;margin-bottom:18px" placeholder="조치 내용 코멘트" oninput="App.onActionComment(this.value)">${esc(state.actionComment)}</textarea>
        <button class="btn-cta purple" onclick="App.submitAction()">완료 보고 제출</button>
      </div>
    </div>`;
  }

  function renderToast() {
    return `<div class="toast"><span class="dot"></span>${esc(state.toast)}</div>`;
  }

  function render() {
    let html = "";
    if (state.screen === "login") html = renderLogin();
    else if (state.screen === "dashboard") html = renderDashboard();
    else if (state.screen === "register") html = renderRegister();
    else if (state.screen === "detail") html = renderDetail();
    else if (state.screen === "approval") html = renderApproval();
    else html = renderLogin();

    if (state.sheet === "assign") html += renderAssignSheet();
    else if (state.sheet === "action") html += renderActionSheet();

    if (state.toast) html += renderToast();

    appEl.innerHTML = html;
  }

  // ===================== 액션 =====================
  const App = {
    login(role) {
      state.role = role;
      state.screen = ROLES[role].home;
      state.selectedId = null;
      state.filter = "all";
      render();
    },
    logout() {
      state.screen = "login";
      state.role = null;
      state.selectedId = null;
      state.sheet = null;
      state.filter = "all";
      render();
    },
    go(screen) {
      state.screen = screen;
      state.sheet = null;
      state.rejectMode = false;
      render();
    },
    goBackHome() {
      state.screen = state.role ? ROLES[state.role].home : "login";
      state.sheet = null;
      render();
    },
    openDetail(id) {
      state.screen = "detail";
      state.selectedId = id;
      state.sheet = null;
      state.rejectMode = false;
      render();
    },
    setFilter(f) {
      state.filter = f;
      render();
    },

    setFormPriority(k) {
      state.form.priority = k;
      render();
    },
    onTitle(v) {
      state.form.title = v;
    },
    onHull(v) {
      state.form.hull = v;
    },
    onZone(v) {
      state.form.zone = v;
    },
    onOwner(v) {
      state.form.owner = v;
    },

    async submitRegister() {
      const f = state.form;
      if (!f.title.trim()) {
        App.toast("지적 내용을 입력하세요");
        return;
      }
      const id = "P-" + (2420 + Math.floor(Math.random() * 600));
      const now = formatNow();
      const np = {
        id,
        title: f.title.trim(),
        hull: f.hull || "-",
        zone: f.zone || "-",
        owner: f.owner || "-",
        status: "unassigned",
        priority: f.priority,
        assignee: null,
        due: null,
        overdue: false,
        created: now,
        timeline: [
          {
            statusKey: "unassigned",
            label: "지적 등록",
            who: "나 (작업자)",
            time: now,
          },
        ],
      };
      try {
        await setDoc(doc(db, "punches", id), {
          ...np,
          createdAt: serverTimestamp(),
        });
      } catch (e) {
        console.error("지적 등록 실패", e);
        App.toast("등록에 실패했습니다. 다시 시도해주세요");
        return;
      }
      state.form = {
        title: "",
        hull: "H2390",
        zone: "",
        owner: "대한해운",
        priority: "mid",
      };
      App.toast("지적이 등록되었습니다");
      App.openDetail(id);
    },

    openAssign() {
      state.sheet = "assign";
      render();
    },
    openAction() {
      state.sheet = "action";
      render();
    },
    closeSheet() {
      state.sheet = null;
      render();
    },

    setAssignee(n) {
      state.assign.to = n;
      render();
    },
    setAssignPriority(k) {
      state.assign.priority = k;
      render();
    },
    onAssignDue(v) {
      state.assign.due = v;
    },

    async confirmAssign() {
      const a = state.assign,
        id = state.selectedId,
        now = formatNow();
      const actor = state.role ? ROLES[state.role].label : "승인자";
      const p = findPunch(id);
      if (!p) return;
      state.sheet = null;
      render();
      try {
        await updateDoc(doc(db, "punches", id), {
          status: "assigned",
          assignee: a.to,
          due: a.due,
          priority: a.priority,
          overdue: false,
          timeline: [
            ...p.timeline,
            {
              statusKey: "assigned",
              label: "배정 · " + a.to,
              who: actor,
              time: now,
            },
          ],
        });
        App.toast(a.to + " 책임자에게 배정되었습니다");
      } catch (e) {
        console.error("배정 처리 실패", e);
        App.toast("배정 처리에 실패했습니다");
      }
    },

    onActionComment(v) {
      state.actionComment = v;
    },
    async submitAction() {
      const id = state.selectedId,
        c = state.actionComment.trim(),
        now = formatNow();
      const p = findPunch(id);
      if (!p) return;
      state.sheet = null;
      state.actionComment = "";
      render();
      try {
        await updateDoc(doc(db, "punches", id), {
          status: "pending",
          overdue: false,
          timeline: [
            ...p.timeline,
            {
              statusKey: "pending",
              label: "조치 완료 보고" + (c ? " · " + c : ""),
              who: p.assignee || "책임자",
              time: now,
            },
          ],
        });
        App.toast("조치 완료가 등록되었습니다");
      } catch (e) {
        console.error("조치 완료 등록 실패", e);
        App.toast("조치 완료 등록에 실패했습니다");
      }
    },

    async doApprove() {
      const id = state.selectedId,
        now = formatNow();
      const actor = state.role ? ROLES[state.role].label : "승인자";
      const p = findPunch(id);
      if (!p) return;
      state.screen = "dashboard";
      state.rejectMode = false;
      render();
      try {
        await updateDoc(doc(db, "punches", id), {
          status: "done",
          overdue: false,
          timeline: [
            ...p.timeline,
            { statusKey: "done", label: "승인 완료", who: actor, time: now },
          ],
        });
        App.toast("승인 처리되었습니다");
      } catch (e) {
        console.error("승인 처리 실패", e);
        App.toast("승인 처리에 실패했습니다");
      }
    },

    async doReject() {
      if (!state.rejectMode) {
        state.rejectMode = true;
        render();
        return;
      }
      const r = state.rejectReason.trim();
      if (!r) {
        App.toast("반려 사유를 입력하세요");
        return;
      }
      const id = state.selectedId,
        now = formatNow();
      const actor = state.role ? ROLES[state.role].label : "승인자";
      const p = findPunch(id);
      if (!p) return;
      state.screen = "dashboard";
      state.rejectMode = false;
      state.rejectReason = "";
      render();
      try {
        await updateDoc(doc(db, "punches", id), {
          status: "rejected",
          timeline: [
            ...p.timeline,
            {
              statusKey: "rejected",
              label: "반려 · " + r,
              who: actor,
              time: now,
            },
          ],
        });
        App.toast("반려 처리되었습니다");
      } catch (e) {
        console.error("반려 처리 실패", e);
        App.toast("반려 처리에 실패했습니다");
      }
    },
    onRejectReason(v) {
      state.rejectReason = v;
    },

    toast(msg) {
      state.toast = msg;
      render();
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => {
        state.toast = null;
        render();
      }, 2600);
    },

    pickImage(id) {
      currentSlotId = id;
      fileInput.click();
    },
    onDragOver(e, el) {
      e.preventDefault();
      el.classList.add("drag-over");
    },
    onDragLeave(e, el) {
      el.classList.remove("drag-over");
    },
    onDrop(e, id) {
      e.preventDefault();
      if (e.currentTarget) e.currentTarget.classList.remove("drag-over");
      const file = e.dataTransfer.files && e.dataTransfer.files[0];
      if (file) readImageFile(file, id);
    },
    removeImage(id) {
      delete state.images[id];
      render();
      const [punchId, field] = id.split(":");
      if (punchId && punchId !== "new" && field) {
        updateDoc(doc(db, "punches", punchId), {
          [`images.${field}`]: null,
        }).catch((e) => console.error("이미지 삭제 실패", e));
      }
    },
  };

  window.App = App;
  render();
})();
