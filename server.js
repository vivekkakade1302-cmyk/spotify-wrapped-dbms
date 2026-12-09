const express = require('express');
const mysql = require('mysql2/promise');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(__dirname));

const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: process.env.DB_PORT || 3306,
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || 'root1234',
  database: process.env.DB_NAME || 'spotify_clone_db'
});

app.get('/api/wrapped/:userId/:year', async (req, res) => {
  try {
    const { userId, year } = req.params;
    const start = `${year}-01-01`;
    const end = `${Number(year) + 1}-01-01`;

    const qSummary = `SELECT ROUND(SUM(seconds_played)/60) AS minutes_listened, COUNT(*) AS total_plays, COUNT(DISTINCT song_id) AS unique_songs FROM listening_history WHERE user_id = ${userId} AND played_at >= '${start}' AND played_at < '${end}';`;
    const qFirstSpin = `SELECT s.title AS first_song, a.artist_name AS artist, DATE_FORMAT(h.played_at, '%e %M %Y, %l:%i %p') AS first_played FROM listening_history h JOIN song s ON s.song_id = h.song_id JOIN song_artist sa ON sa.song_id = s.song_id AND sa.role = 'Main' JOIN artist a ON a.artist_id = sa.artist_id WHERE h.user_id = ${userId} AND h.played_at >= '${start}' AND h.played_at < '${end}' ORDER BY h.played_at ASC LIMIT 1;`;
    const qAge = `SELECT ROUND(2026 - AVG(YEAR(al.release_date)) + 15) AS listening_age, ROUND(AVG(YEAR(al.release_date))) AS avg_release_year FROM listening_history h JOIN song s ON s.song_id = h.song_id JOIN album al ON al.album_id = s.album_id WHERE h.user_id = ${userId} AND h.played_at >= '${start}' AND h.played_at < '${end}';`;
    const qTopGenres = `SELECT g.genre_name, ROUND(SUM(h.seconds_played)/60, 1) AS minutes_listened FROM listening_history h JOIN song s ON s.song_id = h.song_id JOIN genre g ON g.genre_id = s.genre_id WHERE h.user_id = ${userId} AND h.played_at >= '${start}' AND h.played_at < '${end}' GROUP BY g.genre_id, g.genre_name ORDER BY minutes_listened DESC LIMIT 5;`;
    const qTopSongs = `SELECT s.title AS song, a.artist_name AS artist, al.title AS album, COUNT(h.history_id) AS plays FROM listening_history h JOIN song s ON s.song_id = h.song_id JOIN album al ON al.album_id = s.album_id JOIN song_artist sa ON sa.song_id = s.song_id AND sa.role = 'Main' JOIN artist a ON a.artist_id = sa.artist_id WHERE h.user_id = ${userId} AND h.played_at >= '${start}' AND h.played_at < '${end}' GROUP BY s.song_id, s.title, a.artist_name, al.title ORDER BY plays DESC LIMIT 5;`;
    const qTopAlbum = `SELECT al.title AS top_album, a.artist_name, ROUND(SUM(h.seconds_played)/60) AS minutes_listened FROM listening_history h JOIN song s ON s.song_id = h.song_id JOIN album al ON al.album_id = s.album_id JOIN artist a ON a.artist_id = al.artist_id WHERE h.user_id = ${userId} AND h.played_at >= '${start}' AND h.played_at < '${end}' GROUP BY al.album_id, al.title, a.artist_name ORDER BY minutes_listened DESC LIMIT 1;`;
    const qTopArtists = `SELECT a.artist_name, a.top_fan_pct, a.global_fan_rank, ROUND(SUM(h.seconds_played)/60) AS minutes_listened FROM listening_history h JOIN song_artist sa ON sa.song_id = h.song_id JOIN artist a ON a.artist_id = sa.artist_id WHERE h.user_id = ${userId} AND h.played_at >= '${start}' AND h.played_at < '${end}' GROUP BY a.artist_id, a.artist_name, a.top_fan_pct, a.global_fan_rank ORDER BY minutes_listened DESC LIMIT 5;`;
    const qTimeMachine = `SELECT play_year, title, artist_name, plays FROM (SELECT YEAR(h.played_at) AS play_year, s.title, a.artist_name, COUNT(*) AS plays, DENSE_RANK() OVER (PARTITION BY YEAR(h.played_at) ORDER BY COUNT(*) DESC) AS rnk FROM listening_history h JOIN song s ON s.song_id = h.song_id JOIN song_artist sa ON sa.song_id = s.song_id AND sa.role = 'Main' JOIN artist a ON a.artist_id = sa.artist_id WHERE h.user_id = ${userId} AND YEAR(h.played_at) BETWEEN 2020 AND 2025 GROUP BY YEAR(h.played_at), s.song_id, s.title, a.artist_name) t WHERE rnk = 1 ORDER BY play_year ASC;`;

    const [[summary]] = await pool.query(qSummary);
    const [[firstSpin]] = await pool.query(qFirstSpin);
    const [[age]] = await pool.query(qAge);
    const [topGenres] = await pool.query(qTopGenres);
    const [topSongs] = await pool.query(qTopSongs);
    const [[topAlbum]] = await pool.query(qTopAlbum);
    const [topArtists] = await pool.query(qTopArtists);
    const [timeMachine] = await pool.query(qTimeMachine);

    res.json({
      summary, firstSpin, age, topGenres, topSongs, topAlbum, topArtists, timeMachine,
      sqlQueries: { summary: qSummary, firstSpin: qFirstSpin, age: qAge, topGenres: qTopGenres, topSongs: qTopSongs, topAlbum: qTopAlbum, topArtists: qTopArtists, timeMachine: qTimeMachine }
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/query', async (req, res) => {
  try {
    const [rows] = await pool.query(req.body.sql);
    res.json({ rows: Array.isArray(rows[0]) ? rows[0] : rows });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`✅ Live MySQL Wrapped Server running at http://localhost:${PORT}`));
