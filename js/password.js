(() => {
  Store.ready.then(() => {
    const form = document.getElementById("passwordForm");
    if (!form) return;

    const msg = document.getElementById("passwordMessage");

    form.addEventListener("submit", async (event) => {
      event.preventDefault();

      const user = Store.me;

      const current = document.getElementById("curPass").value;
      const next = document.getElementById("newPass").value;
      const again = document.getElementById("newPass2").value;

      if (!user) {
        msg.textContent = "Please log in again.";
        return;
      }
      if (next.length < 6) {
        msg.textContent = "New password must be at least 6 characters.";
        return;
      }
      if (next !== again) {
        msg.textContent = "New passwords do not match.";
        return;
      }

      msg.textContent = "Saving...";

      // Verify the current password by signing in again.
      const { error: checkError } = await supabaseClient.auth.signInWithPassword(
        { email: user.email, password: current },
      );

      if (checkError) {
        msg.textContent = "Current password is incorrect.";
        return;
      }

      const { error } = await supabaseClient.auth.updateUser({
        password: next,
      });

      if (error) {
        msg.textContent = "Could not change password: " + error.message;
        return;
      }

      form.reset();
      msg.textContent = "Password changed successfully.";
    });
  });
})();ord changed successfully.";
  });
})();
