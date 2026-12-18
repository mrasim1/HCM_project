// ============================================================
// HCM data layer - Supabase (replaces the old localStorage code)
// ============================================================

// Pages other than index.html do not load Supabase themselves,
// so this loads the library and the client when they are missing.
(function loadSupabase() {
  // document.write is only safe while the page is still being parsed.
  // Pages that load scripts with "defer" must list the Supabase scripts
  // themselves (see admin.html).
  if (document.readyState !== "loading") return;

  if (!window.supabase) {
    document.write(
      '<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"><\/script>',
    );
  }
  if (typeof supabaseClient === "undefined") {
    document.write('<script src="js/supabase.js"><\/script>');
  }
})();

const Store = (() => {
  const db = () => supabaseClient;
  const t5 = (t) => (t ? String(t).slice(0, 5) : "");
  const d10 = (d) => (d ? String(d).slice(0, 10) : "");
  const todayStr = () => new Date().toLocaleDateString("en-CA");

  // ---------- database row -> app object ----------
  const mapUser = (p) => ({
    id: p.id,
    name: p.name,
    email: p.email,
    role: p.role,
    department: p.department || "",
    salary: Number(p.salary || 0),
    payMethod: p.pay_method || "cheque",
    bankName: p.bank_name || "",
    accountNo: p.account_no || "",
    joined: d10(p.joined_on) || d10(p.created_at) || todayStr(),
  });

  const mapCompany = (c) => ({
    id: c.id,
    name: c.name,
    officeStart: t5(c.office_start) || "09:00",
    graceMinutes: c.grace_minutes ?? 15,
    leaveQuota: c.leave_quota ?? 20,
    latesPerDeduction: c.lates_per_deduction ?? 0,
    workingDays: c.working_days || [1, 2, 3, 4, 5],
  });

  const mapAtt = (a) => ({
    id: a.id,
    employeeId: a.employee_id,
    date: d10(a.attendance_date),
    checkIn: t5(a.check_in),
    checkOut: t5(a.check_out),
    status: a.status,
    late: !!a.late,
    hoursWorked: a.hours_worked == null ? undefined : Number(a.hours_worked),
  });

  const mapLeave = (l) => ({
    id: l.id,
    employeeId: l.employee_id,
    type: l.leave_type,
    from: d10(l.start_date),
    to: d10(l.end_date),
    days: Number(l.days),
    reason: l.reason || "",
    status: l.status,
    comment: l.comment || "",
  });

  const mapPay = (p) => ({
    id: p.id,
    employeeId: p.employee_id,
    month: String(p.month).slice(0, 7),
    paidOn: d10(p.paid_on),
    amount: Number(p.amount || 0),
  });

  const mapHol = (h) => ({
    id: h.id,
    date: d10(h.holiday_date),
    name: h.name,
  });

  // ---------- helpers ----------
  async function fetchAll(table) {
    let all = [];
    let from = 0;
    for (;;) {
      const { data, error } = await db()
        .from(table)
        .select("*")
        .order("id")
        .range(from, from + 999);
      if (error) throw error;
      all = all.concat(data);
      if (data.length < 1000) break;
      from += 1000;
    }
    return all;
  }

  const domReady = () =>
    new Promise((resolve) =>
      document.readyState === "loading"
        ? document.addEventListener("DOMContentLoaded", resolve)
        : resolve(),
    );

  function putLocal(list, item) {
    const i = list.findIndex((x) => x.id === item.id);
    if (i >= 0) list[i] = item;
    else list.push(item);
    return item;
  }

  async function insertRow(table, row, map, list) {
    const { data, error } = await db()
      .from(table)
      .insert(row)
      .select()
      .single();
    if (error) throw error;
    return putLocal(list, map(data));
  }

  async function updateRow(table, id, patch, map, list) {
    const { data, error } = await db()
      .from(table)
      .update(patch)
      .eq("id", id)
      .select()
      .single();
    if (error) throw error;
    return putLocal(list, map(data));
  }

  // ---------- the Store ----------
  const Store = {
    session: null, // { userId, role } or null
    me: null,
    companyId: null,
    company: {},
    users: [],
    attendance: [],
    leaves: [],
    holidays: [],
    payments: [],
    ready: null,

    async load() {
      await domReady();
      const { data } = await db().auth.getSession();
      if (!data.session) return;

      const { data: me, error } = await db()
        .from("profiles")
        .select("*")
        .eq("id", data.session.user.id)
        .maybeSingle();
      if (error || !me) return;

      Store.me = mapUser(me);
      Store.companyId = me.company_id;
      Store.session = { userId: me.id, role: me.role };
      await Store.reloadAll();
    },

    async reloadAll() {
      const [co, users, att, lv, hol, pay] = await Promise.all([
        db().from("companies").select("*").eq("id", Store.companyId).maybeSingle(),
        fetchAll("profiles"),
        fetchAll("attendance"),
        fetchAll("leaves"),
        fetchAll("holidays"),
        fetchAll("payments"),
      ]);
      if (co.error) throw co.error;
      Store.company = co.data ? mapCompany(co.data) : {};
      Store.users = users.map(mapUser);
      Store.attendance = att.map(mapAtt);
      Store.leaves = lv.map(mapLeave);
      Store.holidays = hol.map(mapHol);
      Store.payments = pay.map(mapPay);
    },

    // Calls the secure Edge Function (setup / create / update / delete)
    async fn(action, payload = {}) {
      const { data, error } = await db().functions.invoke("hyper-function", {
        body: { action, ...payload },
      });
      if (error) {
        let msg = error.message;
        try {
          const j = await error.context.json();
          if (j && j.error) msg = j.error;
        } catch (_) {}
        throw new Error(msg);
      }
      if (data && data.error) throw new Error(data.error);
      return data;
    },

    async logout() {
      await db().auth.signOut();
      window.location.href = "index.html";
    },

    // ----- attendance (employee) -----
    addAttendance(r) {
      return insertRow(
        "attendance",
        {
          company_id: Store.companyId,
          employee_id: Store.me.id,
          attendance_date: r.date,
          check_in: r.checkIn,
          check_out: null,
          status: r.status,
          late: !!r.late,
        },
        mapAtt,
        Store.attendance,
      );
    },

    updateAttendance(id, p) {
      const row = {};
      if ("checkOut" in p) row.check_out = p.checkOut || null;
      if ("status" in p) row.status = p.status;
      if ("hoursWorked" in p) row.hours_worked = p.hoursWorked;
      return updateRow("attendance", id, row, mapAtt, Store.attendance);
    },

    // ----- leaves -----
    addLeave(l) {
      return insertRow(
        "leaves",
        {
          company_id: Store.companyId,
          employee_id: Store.me.id,
          leave_type: l.type,
          start_date: l.from,
          end_date: l.to,
          days: l.days,
          reason: l.reason,
          status: "pending",
          comment: "",
        },
        mapLeave,
        Store.leaves,
      );
    },

    updateLeave(id, p) {
      return updateRow(
        "leaves",
        id,
        { status: p.status, comment: p.comment || "" },
        mapLeave,
        Store.leaves,
      );
    },

    // ----- company settings -----
    async saveCompany(c) {
      const { data, error } = await db()
        .from("companies")
        .update({
          name: c.name,
          office_start: c.officeStart,
          grace_minutes: c.graceMinutes,
          leave_quota: c.leaveQuota,
          lates_per_deduction: c.latesPerDeduction,
          working_days: c.workingDays,
        })
        .eq("id", Store.companyId)
        .select()
        .single();
      if (error) throw error;
      Store.company = mapCompany(data);
      return Store.company;
    },

    // ----- holidays -----
    addHoliday(h) {
      return insertRow(
        "holidays",
        { company_id: Store.companyId, holiday_date: h.date, name: h.name },
        mapHol,
        Store.holidays,
      );
    },

    async removeHoliday(id) {
      const { error } = await db().from("holidays").delete().eq("id", id);
      if (error) throw error;
      Store.holidays = Store.holidays.filter((h) => h.id !== id);
    },

    // ----- payments (payroll) -----
    markPaid(p) {
      return insertRow(
        "payments",
        {
          company_id: Store.companyId,
          employee_id: p.employeeId,
          month: p.month + "-01",
          paid_on: p.paidOn,
          amount: p.amount,
        },
        mapPay,
        Store.payments,
      );
    },

    async undoPaid(id) {
      const { error } = await db().from("payments").delete().eq("id", id);
      if (error) throw error;
      Store.payments = Store.payments.filter((p) => p.id !== id);
    },
  };

  function showLoadError(error) {
    const box = document.createElement("div");
    box.style.cssText =
      "background:#fef2f2;color:#991b1b;border:1px solid #fecaca;" +
      "padding:16px;margin:16px;border-radius:10px;font:15px/1.5 sans-serif";
    box.textContent =
      "Could not load your data: " +
      (error && error.message ? error.message : String(error)) +
      " — please send this message to your developer. ";

    const out = document.createElement("button");
    out.type = "button";
    out.textContent = "Log out";
    out.addEventListener("click", () => Store.logout());
    box.append(out);

    document.body.prepend(box);
  }

  Store.ready = Store.load().catch((error) => {
    console.error("HCM could not load data:", error);
    Store.session = null;
    Store.loadError = error;

    // On the login page just show the login form. On every other page
    // show the real error and stop, instead of bouncing back to login.
    const onLoginPage = /(\/|index\.html)$/.test(window.location.pathname);
    if (onLoginPage) return;

    showLoadError(error);
    return new Promise(() => {});
  });

  return Store;
})();

// Read-only compatibility layer so older code (payroll.js etc.)
// keeps working. All real writes go through Store.
const Storage = {
  get(key, fallback = null) {
    const map = {
      hcm_company: () => Store.company,
      hcm_users: () => Store.users,
      hcm_attendance: () => Store.attendance,
      hcm_leaves: () => Store.leaves,
      hcm_holidays: () => Store.holidays,
      hcm_payments: () => Store.payments,
      hcm_session: () => Store.session,
    };
    const read = map[key];
    if (!read) return fallback;
    const value = read();
    if (value == null) return fallback;
    if (key === "hcm_company" && Object.keys(value).length === 0) return fallback;
    return value;
  },

  set() {
    throw new Error("Storage.set is no longer supported. Use Store methods.");
  },

  remove(key) {
    if (key === "hcm_session") Store.logout();
  },
};
