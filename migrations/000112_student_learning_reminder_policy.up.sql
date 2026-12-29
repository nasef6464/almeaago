CREATE TABLE student_learning_reminder_policies (
 user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 enabled boolean NOT NULL DEFAULT false,
 timezone text NOT NULL CHECK (char_length(timezone) BETWEEN 1 AND 64),
 days integer[] NOT NULL,
 minute_of_day integer NOT NULL CHECK (minute_of_day BETWEEN 0 AND 1439),
 quiet_start_minute integer NOT NULL CHECK (quiet_start_minute BETWEEN 0 AND 1439),
 quiet_end_minute integer NOT NULL CHECK (quiet_end_minute BETWEEN 0 AND 1439),
 max_per_week integer NOT NULL CHECK (max_per_week BETWEEN 1 AND 3),
 revision integer NOT NULL CHECK (revision > 0),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK (array_ndims(days)=1 AND array_lower(days,1)=1 AND cardinality(days) BETWEEN 1 AND max_per_week),
 CHECK (array_position(days,NULL) IS NULL AND days <@ ARRAY[1,2,3,4,5,6,7]),
 CHECK ((cardinality(days)<2 OR days[1]<days[2]) AND (cardinality(days)<3 OR days[2]<days[3])),
 CHECK (quiet_start_minute <> quiet_end_minute),
 CHECK (CASE WHEN quiet_start_minute < quiet_end_minute
   THEN minute_of_day < quiet_start_minute OR minute_of_day >= quiet_end_minute
   ELSE minute_of_day >= quiet_end_minute AND minute_of_day < quiet_start_minute END)
);
