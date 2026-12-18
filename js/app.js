const setupForm = document.getElementById("setupForm");
const loginForm = document.getElementById("loginForm");
const message = document.getElementById("message");

function showMessage(text, type = "") {
  message.textContent = text;
  message.className = type;
}

function show(element, on) {
  element.style.display = on ? "" : "none";
}

// Login is always the default screen.
setupForm.classList.add("hidden");
loginForm.classList.remove("hidden");

let needsSetup = false;

const setupBtn = document.createElement("button");
setupBtn.type = "button";
setupBtn.className = "btn-ghost";
setupBtn.textContent = "First-time company setup";
show(setupBtn, false);
loginForm.after(setupBtn);

const backBtn = document.createElement("button");
backBtn.type = "button";
backBtn.className = "btn-ghost";
backBtn.textContent = "Back to login";
show(backBtn, false);
setupForm.after(backBtn);

function showSetup(on) {
  setupForm.classList.toggle("hidden", !on);
  loginForm.classList.toggle("hidden", on);
  show(backBtn, on);
  show(setupBtn, !on && needsSetup);
  showMessage("");
}

setupBtn.addEventListener("click", () => showSetup(true));
backBtn.addEventListener("click", () => showSetup(false));

function goToDashboard(role) {
  window.location.replace(role === "admin" ? "admin.html" : "employee.html");
}

Store.ready.then(async () => {
  // Already logged in? Go straight to the right dashboard.
  if (Store.session) {
    goToDashboard(Store.session.role);
    return;
  }

  // The setup button only appears while no company exists yet.
  try {
    const result = await Store.fn("status");
    needsSetup = Boolean(result && result.needsSetup);
    show(setupBtn, needsSetup);
  } catch (error) {
    console.error("Could not check setup status:", error);
  }
});

// First-time company setup (only works while no company exists)
setupForm.addEventListener("submit", async function (event) {
  event.preventDefault();

  const companyName = document.getElementById("companyName").value.trim();
  const adminName = document.getElementById("adminName").value.trim();
  const adminEmail = document
    .getElementById("adminEmail")
    .value.trim()
    .toLowerCase();
  const adminPassword = document.getElementById("adminPassword").value;

  if (!companyName || !adminName || !adminEmail || !adminPassword) {
    showMessage("Please complete every field.", "error");
    return;
  }

  if (adminPassword.length < 6) {
    showMessage("Password must be at least 6 characters.", "error");
    return;
  }

  const button = setupForm.querySelector("button[type=submit]");
  button.disabled = true;
  showMessage("Creating company...");

  try {
    await Store.fn("setup", {
      companyName,
      adminName,
      email: adminEmail,
      password: adminPassword,
    });

    needsSetup = false;
    setupForm.reset();
    showSetup(false);
    document.getElementById("email").value = adminEmail;
    showMessage("Company created successfully! Please log in.", "success");
  } catch (error) {
    showMessage(error.message, "error");
  } finally {
    button.disabled = false;
  }
});

// Login for Admin or Employee
loginForm.addEventListener("submit", async function (event) {
  event.preventDefault();

  const email = document.getElementById("email").value.trim().toLowerCase();
  const password = document.getElementById("password").value;
  const button = loginForm.querySelector("button[type=submit]");

  button.disabled = true;
  showMessage("Signing in...");

  const { data, error } = await supabaseClient.auth.signInWithPassword({
    email,
    password,
  });

  if (error) {
    showMessage("Invalid email or password.", "error");
    button.disabled = false;
    return;
  }

  const { data: profile } = await supabaseClient
    .from("profiles")
    .select("role")
    .eq("id", data.user.id)
    .maybeSingle();

  if (!profile) {
    await supabaseClient.auth.signOut();
    showMessage(
      "This account has no HCM profile. Please contact your admin.",
      "error",
    );
    button.disabled = false;
    return;
  }

  goToDashboard(profile.role);
});
