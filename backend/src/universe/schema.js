export function initUniverseSchema(db) {
  db.exec(`
    
    CREATE TABLE IF NOT EXISTS driver_attributes (
      id                  INTEGER PRIMARY KEY AUTOINCREMENT,
      driver_id           INTEGER NOT NULL UNIQUE REFERENCES drivers(id),
      qualifying_pace     INTEGER NOT NULL DEFAULT 75,
      race_pace           INTEGER NOT NULL DEFAULT 75,
      tyre_management     INTEGER NOT NULL DEFAULT 75,
      wet_weather         INTEGER NOT NULL DEFAULT 75,
      aggression          INTEGER NOT NULL DEFAULT 75,
      consistency         INTEGER NOT NULL DEFAULT 75,
      adaptability        INTEGER NOT NULL DEFAULT 75,
      starts              INTEGER NOT NULL DEFAULT 75,
      defending           INTEGER NOT NULL DEFAULT 75,
      overtaking          INTEGER NOT NULL DEFAULT 75,
      racecraft           INTEGER NOT NULL DEFAULT 75,
      pressure_handling   INTEGER NOT NULL DEFAULT 75,
      clutch_factor       INTEGER NOT NULL DEFAULT 75,
      mechanical_sympathy INTEGER NOT NULL DEFAULT 75
    );

    
    CREATE TABLE IF NOT EXISTS driver_profiles (
      id                INTEGER PRIMARY KEY AUTOINCREMENT,
      driver_id         INTEGER NOT NULL UNIQUE REFERENCES drivers(id),
      biography         TEXT,
      career_summary    TEXT,
      personality       TEXT,
      driving_style     TEXT,
      strengths         TEXT,
      weaknesses        TEXT,
      media_reputation  TEXT,
      fan_popularity    INTEGER NOT NULL DEFAULT 50,   
      leadership        INTEGER NOT NULL DEFAULT 50,   
      team_reputation   INTEGER NOT NULL DEFAULT 50,   
      team_relationship TEXT,                          
      championship_legacy TEXT,
      biggest_victories   TEXT,                        
      biggest_heartbreaks TEXT,                        
      media_narratives    TEXT                         
    );

    
    
    CREATE TABLE IF NOT EXISTS driver_relationships (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      driver_a_id  INTEGER NOT NULL REFERENCES drivers(id),
      driver_b_id  INTEGER NOT NULL REFERENCES drivers(id),
      rel_type     TEXT    NOT NULL,
      intensity    INTEGER NOT NULL DEFAULT 50,        
      description  TEXT,
      since_season INTEGER,
      UNIQUE (driver_a_id, driver_b_id, rel_type)
    );

    
    CREATE TABLE IF NOT EXISTS team_attributes (
      id                      INTEGER PRIMARY KEY AUTOINCREMENT,
      team_id                 INTEGER NOT NULL UNIQUE REFERENCES teams(id),
      budget                  INTEGER NOT NULL DEFAULT 75,   
      engineering             INTEGER NOT NULL DEFAULT 75,   
      aero                    INTEGER NOT NULL DEFAULT 75,
      strategy                INTEGER NOT NULL DEFAULT 75,
      pit_crew                INTEGER NOT NULL DEFAULT 75,
      engine_reliability      INTEGER NOT NULL DEFAULT 88,   
      gearbox_reliability     INTEGER NOT NULL DEFAULT 90,
      electronics_reliability INTEGER NOT NULL DEFAULT 92,
      development_points      REAL    NOT NULL DEFAULT 0,    
      performance_delta       REAL    NOT NULL DEFAULT 0,    
      morale                  INTEGER NOT NULL DEFAULT 60
    );

    
    CREATE TABLE IF NOT EXISTS driver_confidence (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      driver_id  INTEGER NOT NULL REFERENCES drivers(id),
      season     INTEGER NOT NULL,
      confidence REAL    NOT NULL DEFAULT 50,               
      updated_at TEXT,
      UNIQUE (driver_id, season)
    );

    
    CREATE TABLE IF NOT EXISTS season_awards (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      season      INTEGER NOT NULL,
      award_key   TEXT    NOT NULL,
      award_name  TEXT    NOT NULL,
      category    TEXT    NOT NULL DEFAULT 'official',      
      driver_id   INTEGER REFERENCES drivers(id),
      team_id     INTEGER REFERENCES teams(id),
      winner_name TEXT,
      explanation TEXT,
      stats_json  TEXT,
      created_at  TEXT DEFAULT (datetime('now')),
      UNIQUE (season, award_key)
    );

    
    CREATE TABLE IF NOT EXISTS storylines (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      title           TEXT    NOT NULL,
      story_type      TEXT    NOT NULL DEFAULT 'rivalry',   
      status          TEXT    NOT NULL DEFAULT 'active',    
      season_start    INTEGER,
      season_resolved INTEGER,
      description     TEXT,
      drivers_json    TEXT,                                 
      teams_json      TEXT,                                 
      created_at      TEXT DEFAULT (datetime('now')),
      updated_at      TEXT
    );

    
    CREATE TABLE IF NOT EXISTS universe_events (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      season       INTEGER NOT NULL,
      round_number INTEGER,
      event_type   TEXT    NOT NULL,                        
      headline     TEXT    NOT NULL,
      detail       TEXT,
      driver_id    INTEGER REFERENCES drivers(id),
      team_id      INTEGER REFERENCES teams(id),
      created_at   TEXT DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_ue_season ON universe_events(season);

    
    CREATE TABLE IF NOT EXISTS driver_contracts (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      driver_id    INTEGER NOT NULL REFERENCES drivers(id),
      team_id      INTEGER NOT NULL REFERENCES teams(id),
      start_season INTEGER NOT NULL,
      end_season   INTEGER NOT NULL,
      role         TEXT    NOT NULL DEFAULT 'driver',       
      status       TEXT    NOT NULL DEFAULT 'active',       
      salary_m     REAL,
      UNIQUE (driver_id, start_season)
    );

    
    CREATE TABLE IF NOT EXISTS ai_generations (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      kind         TEXT    NOT NULL,                        
      ref_id       INTEGER NOT NULL,                        
      status       TEXT    NOT NULL DEFAULT 'pending',      
      provider     TEXT,
      attempts     INTEGER NOT NULL DEFAULT 0,
      error        TEXT,
      content_hash TEXT,                                    
      created_at   TEXT DEFAULT (datetime('now')),
      updated_at   TEXT,
      UNIQUE (kind, ref_id)
    );

    
    CREATE TABLE IF NOT EXISTS hall_of_fame (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      driver_id       INTEGER NOT NULL UNIQUE REFERENCES drivers(id),
      inducted_season INTEGER,
      citation        TEXT
    );

    
    CREATE TABLE IF NOT EXISTS season_documentaries (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      season     INTEGER NOT NULL UNIQUE,
      title      TEXT,
      body       TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );
  `);
  db.exec(`
    
    CREATE TABLE IF NOT EXISTS driver_profile_history (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      driver_id     INTEGER NOT NULL REFERENCES drivers(id),
      season        INTEGER NOT NULL,
      personality   TEXT,
      driving_style TEXT,
      reputation    TEXT,
      strengths     TEXT,
      weaknesses    TEXT,
      public_image  TEXT,
      career_status TEXT,           
      season_line   TEXT,           
      created_at    TEXT DEFAULT (datetime('now')),
      UNIQUE (driver_id, season)
    );

    
    CREATE TABLE IF NOT EXISTS driver_attribute_history (
      id                  INTEGER PRIMARY KEY AUTOINCREMENT,
      driver_id           INTEGER NOT NULL REFERENCES drivers(id),
      season              INTEGER NOT NULL,
      qualifying_pace     INTEGER, race_pace INTEGER, tyre_management INTEGER,
      wet_weather         INTEGER, aggression INTEGER, consistency INTEGER,
      adaptability        INTEGER, starts INTEGER, defending INTEGER,
      overtaking          INTEGER, racecraft INTEGER, pressure_handling INTEGER,
      clutch_factor       INTEGER, mechanical_sympathy INTEGER,
      changes_json        TEXT,     
      UNIQUE (driver_id, season)
    );

    
    CREATE TABLE IF NOT EXISTS relationship_history (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      relationship_id INTEGER NOT NULL REFERENCES driver_relationships(id),
      season          INTEGER,
      round_number    INTEGER,
      chemistry       INTEGER,
      respect         INTEGER,
      tension         INTEGER,
      event           TEXT,         
      created_at      TEXT DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_relhist_rel ON relationship_history(relationship_id);

    
    CREATE TABLE IF NOT EXISTS news (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      season          INTEGER NOT NULL,
      round_number    INTEGER,
      race_weekend_id INTEGER REFERENCES race_weekends(id),
      source          TEXT NOT NULL,       
      category        TEXT NOT NULL,       
      headline        TEXT NOT NULL,
      summary         TEXT,
      importance      INTEGER NOT NULL DEFAULT 2,  
      drivers_json    TEXT,                
      team_id         INTEGER REFERENCES teams(id),
      created_at      TEXT DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_news_season ON news(season);
    CREATE INDEX IF NOT EXISTS idx_news_weekend ON news(race_weekend_id);

    
    CREATE TABLE IF NOT EXISTS achievements (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      driver_id       INTEGER NOT NULL REFERENCES drivers(id),
      achievement_key TEXT NOT NULL,
      label           TEXT NOT NULL,
      detail          TEXT,
      season          INTEGER,
      tier            TEXT DEFAULT 'bronze',   
      created_at      TEXT DEFAULT (datetime('now')),
      UNIQUE (driver_id, achievement_key)
    );
  `);
  try {
    db.exec("ALTER TABLE teams ADD COLUMN story TEXT");
  } catch {}
  db.exec(`
    CREATE TABLE IF NOT EXISTS manual_relationship_events (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      race_weekend_id INTEGER NOT NULL REFERENCES race_weekends(id),
      driver_a_id     INTEGER NOT NULL REFERENCES drivers(id),
      driver_b_id     INTEGER NOT NULL REFERENCES drivers(id),
      rel_type        TEXT    NOT NULL,
      description     TEXT,
      d_chem          INTEGER NOT NULL DEFAULT 0,
      d_resp          INTEGER NOT NULL DEFAULT 0,
      d_tens          INTEGER NOT NULL DEFAULT 0,
      created_at      TEXT DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_mre_weekend ON manual_relationship_events(race_weekend_id);
  `);
  try {
    db.exec("ALTER TABLE news ADD COLUMN is_manual_rel INTEGER NOT NULL DEFAULT 0");
  } catch {}
  db.exec(`
    CREATE TABLE IF NOT EXISTS follower_history (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      driver_id       INTEGER NOT NULL REFERENCES drivers(id),
      race_weekend_id INTEGER REFERENCES race_weekends(id),
      season          INTEGER,
      round_number    INTEGER,
      followers       INTEGER NOT NULL,
      delta           INTEGER NOT NULL DEFAULT 0,
      reason          TEXT,
      created_at      TEXT DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_fh_driver ON follower_history(driver_id);
  `);
  db.exec(`CREATE TABLE IF NOT EXISTS dna_evolved (season INTEGER PRIMARY KEY)`);
  for (const col of ['team_relationship', 'championship_legacy', 'biggest_victories', 'biggest_heartbreaks', 'media_narratives', 'career_chapter']) {
    try {
      db.exec(`ALTER TABLE driver_profile_history ADD COLUMN ${col} TEXT`);
    } catch {}
  }
  try {
    db.exec("ALTER TABLE driver_profiles ADD COLUMN career_chapter TEXT");
  } catch {}
  try {
    db.exec("ALTER TABLE driver_profiles ADD COLUMN career_arc TEXT");
  } catch {}
  try {
    db.exec("ALTER TABLE driver_profiles ADD COLUMN epithet TEXT");
  } catch {}
  try {
    db.exec("ALTER TABLE driver_profiles ADD COLUMN social_followers INTEGER NOT NULL DEFAULT 0");
  } catch {}
  try {
    db.exec("ALTER TABLE driver_profile_history ADD COLUMN career_arc TEXT");
  } catch {}
  try {
    db.exec("ALTER TABLE driver_profile_history ADD COLUMN epithet TEXT");
  } catch {}
  try {
    db.exec("ALTER TABLE race_weekends ADD COLUMN result_locked INTEGER NOT NULL DEFAULT 0");
  } catch {}
  try {
    db.exec("ALTER TABLE driver_relationships ADD COLUMN chemistry INTEGER");
  } catch {}
  try {
    db.exec("ALTER TABLE driver_relationships ADD COLUMN respect INTEGER");
  } catch {}
  try {
    db.exec("ALTER TABLE driver_relationships ADD COLUMN tension INTEGER");
  } catch {}
  const _unmigrated = db.prepare('SELECT id, rel_type, intensity FROM driver_relationships WHERE chemistry IS NULL').all();
  for (const r of _unmigrated) {
    const i = Number(r.intensity);
    let chemistry = 0,
      respect = 60,
      tension = 20;
    switch (r.rel_type) {
      case 'friendship':
        chemistry = i;
        respect = 70 + i / 5;
        tension = 10;
        break;
      case 'teammate_chemistry':
        chemistry = i - 20;
        respect = 60 + i / 4;
        tension = 100 - i;
        break;
      case 'mentor':
        chemistry = i - 10;
        respect = 80 + i / 10;
        tension = 5;
        break;
      case 'rivalry':
        chemistry = -i / 3;
        respect = 55 + i / 4;
        tension = i;
        break;
      case 'conflict':
        chemistry = -i;
        respect = 30;
        tension = i;
        break;
    }
    db.prepare('UPDATE driver_relationships SET chemistry = ?, respect = ?, tension = ? WHERE id = ?').run(Math.round(Math.max(-100, Math.min(100, chemistry))), Math.round(Math.max(0, Math.min(100, respect))), Math.round(Math.max(0, Math.min(100, tension))), Number(r.id));
  }
  try {
    db.exec("ALTER TABLE race_highlights ADD COLUMN importance INTEGER NOT NULL DEFAULT 2");
  } catch {}
  try {
    db.exec("ALTER TABLE race_highlights ADD COLUMN significance TEXT");
  } catch {}
  try {
    db.exec("ALTER TABLE driver_profiles ADD COLUMN media_pressure INTEGER NOT NULL DEFAULT 30");
  } catch {}
  db.exec(`
    CREATE TABLE IF NOT EXISTS perception_history (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      driver_id       INTEGER NOT NULL REFERENCES drivers(id),
      race_weekend_id INTEGER REFERENCES race_weekends(id),
      season          INTEGER,
      round_number    INTEGER,
      fan_popularity  INTEGER,
      media_pressure  INTEGER,
      team_reputation INTEGER,
      leadership      INTEGER,
      media_verdict   TEXT,
      change_reason   TEXT,
      created_at      TEXT DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_perc_driver ON perception_history(driver_id);
    CREATE INDEX IF NOT EXISTS idx_perc_weekend ON perception_history(race_weekend_id);
  `);
  try {
    db.exec("ALTER TABLE race_weekends ADD COLUMN weather TEXT");
  } catch {}
  try {
    db.exec("ALTER TABLE race_weekends ADD COLUMN safety_cars INTEGER");
  } catch {}
  try {
    db.exec("ALTER TABLE race_weekends ADD COLUMN sim_details TEXT");
  } catch {}
  try {
    db.exec("ALTER TABLE race_weekends ADD COLUMN narrative_hash TEXT");
  } catch {}
  try {
    db.exec("ALTER TABLE drivers ADD COLUMN retired_season INTEGER");
  } catch {}
  db.exec(`
    CREATE TABLE IF NOT EXISTS prospects (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      name          TEXT NOT NULL,
      nationality   TEXT,
      age           INTEGER,
      f2_position   INTEGER,      
      hype          INTEGER,      
      potential     INTEGER,      
      qualifying_pace INTEGER, race_pace INTEGER, overtaking INTEGER,
      consistency   INTEGER, wet_weather INTEGER, aggression INTEGER,
      archetype     TEXT,
      scouting_note TEXT,
      promoted      INTEGER NOT NULL DEFAULT 0,   
      promoted_driver_id INTEGER,                 
      created_season INTEGER
    );
  `);
  db.exec(`
    CREATE TABLE IF NOT EXISTS fia_bulletins (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      season        INTEGER,
      round_number  INTEGER,
      race_weekend_id INTEGER REFERENCES race_weekends(id),
      kind          TEXT,         
      severity      INTEGER,      
      driver_id     INTEGER REFERENCES drivers(id),
      team_id       INTEGER REFERENCES teams(id),
      headline      TEXT NOT NULL,
      ruling        TEXT,
      grid_penalty  INTEGER NOT NULL DEFAULT 0,   
      points_penalty INTEGER NOT NULL DEFAULT 0,  
      fine_k        INTEGER NOT NULL DEFAULT 0,   
      created_at    TEXT DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_fia_season ON fia_bulletins(season);
  `);
  try {
    db.exec("ALTER TABLE team_attributes ADD COLUMN cost_cap_strikes INTEGER NOT NULL DEFAULT 0");
  } catch {}
  try {
    db.exec("ALTER TABLE prospects ADD COLUMN series TEXT NOT NULL DEFAULT 'F2'");
  } catch {}
  db.exec(`
    CREATE TABLE IF NOT EXISTS expansion_candidates (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      name          TEXT NOT NULL,
      nationality   TEXT,
      backstory     TEXT,
      entry_budget  INTEGER,      
      base_strength INTEGER,      
      color_primary TEXT,
      admitted      INTEGER NOT NULL DEFAULT 0,
      admitted_team_id INTEGER,
      admitted_season  INTEGER
    );
  `);
  try {
    db.exec("ALTER TABLE team_attributes ADD COLUMN status TEXT NOT NULL DEFAULT 'active'");
  } catch {}
  try {
    db.exec("ALTER TABLE team_attributes ADD COLUMN notice_started_season INTEGER");
  } catch {}
  try {
    db.exec("ALTER TABLE team_attributes ADD COLUMN eliminated_season INTEGER");
  } catch {}
  try {
    db.exec("ALTER TABLE team_attributes ADD COLUMN can_reenter INTEGER NOT NULL DEFAULT 1");
  } catch {}
  try {
    db.exec("ALTER TABLE driver_profiles ADD COLUMN available_free_agent INTEGER NOT NULL DEFAULT 0");
  } catch {}
  try {
    db.exec("ALTER TABLE driver_profiles ADD COLUMN free_agent_since_season INTEGER");
  } catch {}
  db.exec(`
    CREATE TABLE IF NOT EXISTS team_lifecycle_events (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      team_id     INTEGER NOT NULL REFERENCES teams(id),
      season      INTEGER,
      event_type  TEXT NOT NULL,          
      detail      TEXT,
      created_at  TEXT DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_tle_team ON team_lifecycle_events(team_id);
  `);
  db.exec(`
    CREATE TABLE IF NOT EXISTS driver_career_story (
      driver_id  INTEGER PRIMARY KEY REFERENCES drivers(id),
      story      TEXT,
      story_hash TEXT,
      updated_at TEXT DEFAULT (datetime('now'))
    );
  `);
  try {
    db.exec("ALTER TABLE teams ADD COLUMN epithet TEXT");
  } catch {}
  db.exec(`CREATE TABLE IF NOT EXISTS team_epithet_done (season INTEGER PRIMARY KEY)`);
  db.exec(`
    CREATE TABLE IF NOT EXISTS message_threads (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      driver_id      INTEGER REFERENCES drivers(id),
      team_id        INTEGER REFERENCES teams(id),
      kind           TEXT NOT NULL,        
      status         TEXT NOT NULL DEFAULT 'open',   
      resolution     TEXT,                 
      created_season INTEGER,
      created_weekend INTEGER,
      created_at     TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS messages (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      thread_id      INTEGER NOT NULL REFERENCES message_threads(id),
      sender_type    TEXT NOT NULL,        
      sender_id      INTEGER,
      recipient_id   INTEGER,
      format         TEXT NOT NULL DEFAULT 'dm',  
      content        TEXT,
      generated_by_ai INTEGER NOT NULL DEFAULT 0,
      created_season INTEGER,
      created_weekend INTEGER,
      read           INTEGER NOT NULL DEFAULT 0,
      created_at     TEXT DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_msg_thread ON messages(thread_id);
  `);
  try {
    db.exec("ALTER TABLE prospects ADD COLUMN development_stage INTEGER NOT NULL DEFAULT 0");
  } catch {}
  try {
    db.exec("ALTER TABLE prospects ADD COLUMN academy_team_id INTEGER");
  } catch {}
  db.exec(`CREATE TABLE IF NOT EXISTS prospect_dev_done (season INTEGER PRIMARY KEY)`);
  db.exec(`
    CREATE TABLE IF NOT EXISTS fia_panel_mood (
      season     INTEGER PRIMARY KEY,
      mood       TEXT,               
      strictness REAL                
    );
    CREATE TABLE IF NOT EXISTS fia_result_mutations (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      bulletin_id INTEGER REFERENCES fia_bulletins(id),
      race_weekend_id INTEGER,
      driver_id   INTEGER,
      field       TEXT,              
      before_val  REAL,
      after_val   REAL,
      created_at  TEXT DEFAULT (datetime('now'))
    );
  `);
  try {
    db.exec("ALTER TABLE fia_bulletins ADD COLUMN race_ban INTEGER NOT NULL DEFAULT 0");
  } catch {}
  try {
    db.exec("ALTER TABLE fia_bulletins ADD COLUMN applied INTEGER NOT NULL DEFAULT 0");
  } catch {}
  try {
    db.exec("ALTER TABLE fia_bulletins ADD COLUMN offense_number INTEGER");
  } catch {}
  db.exec(`
    CREATE TABLE IF NOT EXISTS lap_data (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      race_weekend_id INTEGER NOT NULL REFERENCES race_weekends(id),
      driver_id       INTEGER NOT NULL REFERENCES drivers(id),
      lap_number      INTEGER NOT NULL,
      position        INTEGER,
      gap_to_leader_seconds REAL,
      tire_compound   TEXT,          
      tire_age        INTEGER,
      pit_stop        INTEGER NOT NULL DEFAULT 0,
      sector1_time    REAL,
      sector2_time    REAL,
      sector3_time    REAL
    );
    CREATE INDEX IF NOT EXISTS idx_lap_race_driver ON lap_data(race_weekend_id, driver_id, lap_number);
  `);
  db.exec(`
    CREATE TABLE IF NOT EXISTS sponsors (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      team_id      INTEGER NOT NULL REFERENCES teams(id),
      sponsor_name TEXT NOT NULL,
      tier         TEXT,             
      revenue_base REAL NOT NULL DEFAULT 0,   
      revenue_per_win REAL NOT NULL DEFAULT 0,
      revenue_per_podium REAL NOT NULL DEFAULT 0,
      since_season INTEGER,
      UNIQUE(team_id, sponsor_name)
    );
    CREATE TABLE IF NOT EXISTS press_conferences (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      race_weekend_id INTEGER REFERENCES race_weekends(id),
      driver_id       INTEGER REFERENCES drivers(id),
      qa_json         TEXT,
      generated_by_ai INTEGER NOT NULL DEFAULT 0,
      created_at      TEXT DEFAULT (datetime('now')),
      UNIQUE(race_weekend_id, driver_id)
    );
    CREATE TABLE IF NOT EXISTS forum_threads (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      race_weekend_id INTEGER REFERENCES race_weekends(id),
      season          INTEGER,
      title           TEXT,
      body            TEXT,
      sentiment       INTEGER,       
      driver_id       INTEGER,
      created_at      TEXT DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_forum_weekend ON forum_threads(race_weekend_id);
  `);
  try {
    db.exec("ALTER TABLE driver_profiles ADD COLUMN fitness INTEGER NOT NULL DEFAULT 100");
  } catch {}
  try {
    db.exec("ALTER TABLE driver_profiles ADD COLUMN injured_until_round INTEGER");
  } catch {}
  try {
    db.exec("ALTER TABLE driver_profiles ADD COLUMN injured_season INTEGER");
  } catch {}
  try {
    db.exec("ALTER TABLE driver_profiles ADD COLUMN farewell_tour INTEGER NOT NULL DEFAULT 0");
  } catch {}
  try {
    db.exec("ALTER TABLE driver_profiles ADD COLUMN farewell_start_season INTEGER");
  } catch {}
  try {
    db.exec("ALTER TABLE seasons ADD COLUMN reg_era TEXT");
  } catch {}
  try {
    db.exec("ALTER TABLE seasons ADD COLUMN reg_reset INTEGER NOT NULL DEFAULT 0");
  } catch {}
  try {
    db.exec("ALTER TABLE race_weekends ADD COLUMN setup_bias TEXT");
  } catch {}
  db.exec(`CREATE TABLE IF NOT EXISTS sponsor_seed_done (team_id INTEGER PRIMARY KEY)`);
  db.exec(`
    
    CREATE TABLE IF NOT EXISTS offseason_storylines (
      id INTEGER PRIMARY KEY AUTOINCREMENT, driver_id INTEGER, season INTEGER,
      body TEXT, created_at TEXT DEFAULT (datetime('now')), UNIQUE(driver_id, season)
    );
    
    CREATE TABLE IF NOT EXISTS rivalry_documentary (
      id INTEGER PRIMARY KEY AUTOINCREMENT, driver_lo INTEGER, driver_hi INTEGER,
      title TEXT, story TEXT, story_hash TEXT, updated_at TEXT DEFAULT (datetime('now')),
      UNIQUE(driver_lo, driver_hi)
    );
    
    CREATE TABLE IF NOT EXISTS driver_podcasts (
      id INTEGER PRIMARY KEY AUTOINCREMENT, driver_id INTEGER, season INTEGER,
      round_number INTEGER, transcript_json TEXT, generated_by_ai INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now'))
    );
    
    CREATE TABLE IF NOT EXISTS user_predictions (
      id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT, race_weekend_id INTEGER,
      driver_a_id INTEGER, driver_b_id INTEGER, predicted_id INTEGER,
      actual_id INTEGER, correct INTEGER, resolved INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS sim_prediction_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT, race_weekend_id INTEGER UNIQUE,
      predicted_winner_id INTEGER, actual_winner_id INTEGER, correct INTEGER,
      season INTEGER, created_at TEXT DEFAULT (datetime('now'))
    );
    
    CREATE TABLE IF NOT EXISTS team_staff (
      team_id INTEGER PRIMARY KEY, principal_name TEXT, principal_trait TEXT,
      td_name TEXT, td_trait TEXT, updated_season INTEGER
    );
    
    CREATE TABLE IF NOT EXISTS team_social_posts (
      id INTEGER PRIMARY KEY AUTOINCREMENT, team_id INTEGER, season INTEGER,
      round_number INTEGER, body TEXT, likes INTEGER, created_at TEXT DEFAULT (datetime('now'))
    );
    
    CREATE TABLE IF NOT EXISTS team_dev_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT, team_id INTEGER, season INTEGER,
      aero REAL, engineering REAL, strategy REAL, pit_crew REAL, reliability REAL,
      total REAL, UNIQUE(team_id, season)
    );
    
    CREATE TABLE IF NOT EXISTS season_arcs (
      season INTEGER PRIMARY KEY, label TEXT, framing TEXT, story_hash TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS power_ranking_shows (
      id INTEGER PRIMARY KEY AUTOINCREMENT, season INTEGER, round_number INTEGER,
      body TEXT, created_at TEXT DEFAULT (datetime('now')), UNIQUE(season, round_number)
    );
    CREATE TABLE IF NOT EXISTS dynasties (
      id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT, subject_id INTEGER, subject_name TEXT,
      start_season INTEGER, end_season INTEGER, ongoing INTEGER DEFAULT 1, seasons INTEGER,
      UNIQUE(kind, subject_id, start_season)
    );
  `);
  try {
    db.exec("ALTER TABLE message_threads ADD COLUMN mcq_json TEXT");
  } catch {}
  try {
    db.exec("ALTER TABLE message_threads ADD COLUMN branch_flavor_json TEXT");
  } catch {}
  try {
    db.exec("ALTER TABLE message_threads ADD COLUMN leverage_tier TEXT");
  } catch {}
  db.exec(`CREATE TABLE IF NOT EXISTS offseason_done (season INTEGER PRIMARY KEY);
           CREATE TABLE IF NOT EXISTS dynasty_done (season INTEGER PRIMARY KEY);
           CREATE TABLE IF NOT EXISTS teamstaff_seeded (team_id INTEGER PRIMARY KEY);`);
  db.exec(`CREATE TABLE IF NOT EXISTS scouting_done (season INTEGER, tick TEXT, PRIMARY KEY(season, tick))`);
  try {
    db.exec("ALTER TABLE message_threads ADD COLUMN buyout_cost REAL");
  } catch {}
  try {
    db.exec("ALTER TABLE message_threads ADD COLUMN facts_json TEXT");
  } catch {}
  try {
    db.exec("ALTER TABLE message_threads ADD COLUMN branch_tree_json TEXT");
  } catch {}
  try {
    db.exec("ALTER TABLE message_threads ADD COLUMN displaced_driver_id INTEGER");
  } catch {}
  try {
    db.exec("ALTER TABLE message_threads ADD COLUMN progressed INTEGER NOT NULL DEFAULT 0");
  } catch {}
  try {
    db.exec("ALTER TABLE message_threads ADD COLUMN target_season INTEGER");
  } catch {}
  try {
    db.exec("ALTER TABLE driver_profiles ADD COLUMN player_engaged INTEGER NOT NULL DEFAULT 0");
  } catch {}
}
