const { initDb, getDb } = require('./db');

async function test() {
  try {
    await initDb();
    const db = getDb();
    console.log("Database initialized. Testing user table insertion...");
    
    // Insert test user
    await db.run(
      "INSERT INTO users (username, email, password_hash, avatar_color) VALUES (?, ?, ?, ?)",
      ['testuser', 'test@example.com', 'hash', 'hsl(200, 70%, 50%)']
    );
    console.log("Inserted user 'testuser'!");
    
    const user = await db.get("SELECT * FROM users WHERE username = ?", ['testuser']);
    console.log("Fetched user:", user);
    
    console.log("Cleaning up...");
    await db.run("DELETE FROM users WHERE username = ?", ['testuser']);
    console.log("Cleaned up database. Everything is working correctly!");
    process.exit(0);
  } catch (err) {
    console.error("Test failed:", err.message);
    process.exit(1);
  }
}

test();
