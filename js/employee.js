function getLocalDate() {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

Store.ready.then(() => {
  if (!document.getElementById("checkInBtn") || !requireRole("employee")) return;

  const currentUser = Store.me;
  const company = Store.company;
  const statusText = document.getElementById("attendanceStatus");
  const checkInBtn = document.getElementById("checkInBtn");
  const checkOutBtn = document.getElementById("checkOutBtn");
  const historyBox = document.getElementById("myAttendance");

  document.getElementById("employeeTitle").textContent =
    "Welcome, " + currentUser.name;

  function getMyRecords() {
    return Store.attendance.filter(
      (record) => record.employeeId === currentUser.id,
    );
  }

  function renderAttendance() {
    const records = getMyRecords();
    const today = getLocalDate();

    const record = records.find((item) => item.date === today);

    if (!record) {
      statusText.textContent = "You have not checked in today.";
      checkInBtn.disabled = false;
      checkOutBtn.disabled = true;
    } else {
      statusText.textContent =
        "Check-in: " +
        record.checkIn +
        " | Check-out: " +
        (record.checkOut || "Not checked out") +
        " | Status: " +
        record.status;

      checkInBtn.disabled = true;
      checkOutBtn.disabled = !record.checkIn || Boolean(record.checkOut);
    }

    historyBox.replaceChildren();

    records
      .slice()
      .sort((a, b) => b.date.localeCompare(a.date))
      .forEach((item) => {
        const row = document.createElement("p");
        row.textContent = `${item.date} | In: ${item.checkIn} | Out: ${
          item.checkOut || "—"
        } | ${item.status}`;

        row.className =
          "rec " +
          (item.status === "late"
            ? "late"
            : item.status === "half day"
              ? "half"
              : "present");
        historyBox.append(row);
      });

    if (records.length === 0) {
      historyBox.textContent = "No attendance records yet.";
    }
  }

  checkInBtn.addEventListener("click", async () => {
    const today = getLocalDate();

    if (getMyRecords().some((record) => record.date === today)) {
      statusText.textContent = "You have already checked in today.";
      return;
    }

    checkInBtn.disabled = true;

    const now = new Date();
    const time = now.toTimeString().slice(0, 5);

    const [startHour, startMinute] = (company.officeStart || "09:00")
      .split(":")
      .map(Number);

    const startMinutes = startHour * 60 + startMinute;
    const grace = Number(company.graceMinutes || 0);
    const currentMinutes = now.getHours() * 60 + now.getMinutes();

    const status = currentMinutes > startMinutes + grace ? "late" : "present";

    try {
      await Store.addAttendance({
        date: today,
        checkIn: time,
        status,
        late: status === "late",
      });
    } catch (error) {
      statusText.textContent = "Could not save check-in: " + error.message;
      checkInBtn.disabled = false;
      return;
    }

    renderAttendance();
  });

  checkOutBtn.addEventListener("click", async () => {
    const today = getLocalDate();

    const record = getMyRecords().find((item) => item.date === today);

    if (!record || !record.checkIn || record.checkOut) {
      statusText.textContent =
        "You need an active check-in before checking out.";
      return;
    }

    checkOutBtn.disabled = true;

    const now = new Date();
    const checkOut = now.toTimeString().slice(0, 5);

    const [inHour, inMinute] = record.checkIn.split(":").map(Number);
    const [outHour, outMinute] = checkOut.split(":").map(Number);

    const hoursWorked = Math.max(
      0,
      (outHour * 60 + outMinute - inHour * 60 - inMinute) / 60,
    );

    const patch = { checkOut, hoursWorked };
    if (hoursWorked < 5) patch.status = "half day";

    try {
      await Store.updateAttendance(record.id, patch);
    } catch (error) {
      statusText.textContent = "Could not save check-out: " + error.message;
      checkOutBtn.disabled = false;
      return;
    }

    renderAttendance();
  });

  function getDateString(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  document
    .getElementById("employeeHelperForm")
    .addEventListener("submit", (event) => {
      event.preventDefault();

      const question = document
        .getElementById("employeeQuestion")
        .value.toLowerCase();

      const records = getMyRecords();
      const today = getLocalDate();
      const todayRecord = records.find((item) => item.date === today);

      let answer = "Try asking: Was I late today?";

      if (question.includes("late")) {
        answer = todayRecord
          ? todayRecord.status === "late"
            ? "Your attendance is marked late today."
            : "Your attendance is not marked late today."
          : "No attendance record exists for today.";
      } else if (question.includes("hour")) {
        const weekStart = new Date();
        weekStart.setDate(weekStart.getDate() - 6);

        const total = records
          .filter((item) => item.date >= getDateString(weekStart))
          .reduce((sum, item) => sum + (item.hoursWorked || 0), 0);

        answer = "Recorded hours over the last 7 days: " + total.toFixed(2);
      } else if (question.includes("attendance")) {
        answer = "You have " + records.length + " attendance record(s).";
      }

      document.getElementById("employeeAnswer").textContent = answer;
    });

  renderAttendance();
});
