(() => {
  Store.ready.then(() => {
    const form = document.getElementById("settingsForm");
    if (!form || !requireRole("admin")) return;

    const $ = (id) => document.getElementById(id);
    const company = Store.company;

    $("setName").value = company.name || "";
    $("setStart").value = company.officeStart || "09:00";
    $("setGrace").value = company.graceMinutes ?? 15;
    $("setQuota").value = company.leaveQuota ?? 20;
    $("setLates").value = company.latesPerDeduction ?? 0;

    const workDays = company.workingDays || [1, 2, 3, 4, 5];
    document.querySelectorAll("input[name=wd]").forEach((box) => {
      box.checked = workDays.includes(Number(box.value));
    });

    form.addEventListener("submit", async (event) => {
      event.preventDefault();

      const days = [
        ...document.querySelectorAll("input[name=wd]:checked"),
      ].map((box) => Number(box.value));

      if (days.length === 0) {
        $("settingsMessage").textContent = "Select at least one working day.";
        return;
      }

      try {
        await Store.saveCompany({
          name: $("setName").value.trim() || "HCM Lite",
          officeStart: $("setStart").value || "09:00",
          graceMinutes: Number($("setGrace").value) || 0,
          leaveQuota: Number($("setQuota").value) || 0,
          latesPerDeduction: Number($("setLates").value) || 0,
          workingDays: days,
        });
        $("settingsMessage").textContent = "Settings saved.";
      } catch (error) {
        $("settingsMessage").textContent = "Could not save: " + error.message;
      }
    });

    // Holidays
    const list = $("holidayList");

    function renderHolidays() {
      const holidays = Store.holidays
        .slice()
        .sort((a, b) => a.date.localeCompare(b.date));

      list.replaceChildren();
      if (holidays.length === 0) {
        list.textContent = "No holidays added.";
        return;
      }

      holidays.forEach((h) => {
        const row = document.createElement("div");
        row.className = "rec leave";
        row.textContent = `${h.date} — ${h.name} `;

        const del = document.createElement("button");
        del.type = "button";
        del.className = "btn-out";
        del.textContent = "Remove";
        del.style.cssText = "margin:0 0 0 10px;padding:4px 10px;font-size:13px";
        del.addEventListener("click", async () => {
          del.disabled = true;
          try {
            await Store.removeHoliday(h.id);
          } catch (error) {
            $("holidayMessage").textContent = "Error: " + error.message;
          }
          renderHolidays();
        });

        row.append(del);
        list.append(row);
      });
    }

    $("holidayForm").addEventListener("submit", async (event) => {
      event.preventDefault();
      const date = $("holDate").value;
      const name = $("holName").value.trim();

      if (!date || !name) return;
      if (Store.holidays.some((h) => h.date === date)) {
        $("holidayMessage").textContent = "That date is already a holiday.";
        return;
      }

      try {
        await Store.addHoliday({ date, name });
        $("holidayForm").reset();
        $("holidayMessage").textContent = "Holiday added.";
      } catch (error) {
        $("holidayMessage").textContent = "Error: " + error.message;
      }
      renderHolidays();
    });

    // Backup (download a copy of the data). Restore is no longer needed
    // because the data now lives safely in the database.
    $("exportBtn").addEventListener("click", () => {
      const data = {
        company: Store.company,
        users: Store.users,
        attendance: Store.attendance,
        leaves: Store.leaves,
        holidays: Store.holidays,
        payments: Store.payments,
      };

      const a = document.createElement("a");
      a.href = URL.createObjectURL(
        new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
      );
      a.download = "hcm-backup-" + Payroll.fmtDate(new Date()) + ".json";
      document.body.append(a);
      a.click();
      a.remove();
      $("backupMessage").textContent = "Backup downloaded.";
    });

    $("importFile").addEventListener("change", (event) => {
      event.target.value = "";
      $("backupMessage").textContent =
        "Restore is turned off: your data is stored in the database now.";
    });

    renderHolidays();
  });
})();
  renderHolidays();
})();
