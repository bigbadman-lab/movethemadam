export const CLICK_BATCH_SCRIPT = `
local claimed = redis.call("SET", KEYS[2], "1", "NX", "EX", ARGV[2])
if not claimed then
  local current = redis.call("GET", KEYS[1])
  return { tonumber(current) or 0, 0, -1, -1 }
end

local incr_ok, total = pcall(redis.call, "INCRBY", KEYS[1], ARGV[1])
if not incr_ok then
  redis.call("DEL", KEYS[2])
  return redis.error_reply("CLICK_INCREMENT_FAILED")
end

local online = -1
local recent = -1
if ARGV[5] == "1" then
  redis.call("ZADD", KEYS[3], ARGV[4], ARGV[3])
  if ARGV[7] ~= "" then
    redis.call("SADD", KEYS[4], ARGV[7])
    redis.call("EXPIRE", KEYS[4], ARGV[8])
  end
  redis.call("ZADD", KEYS[5], ARGV[4], ARGV[3])
  online = redis.call("ZCOUNT", KEYS[3], ARGV[6], "+inf")
  recent = redis.call("ZCOUNT", KEYS[5], ARGV[9], "+inf")
end

return { total, 1, online, recent }
`;

export const RATE_LIMIT_SCRIPT = `
local n = redis.call("INCR", KEYS[1])
if n == 1 then
  redis.call("EXPIRE", KEYS[1], ARGV[1])
end
return n
`;

export const PRESENCE_SCRIPT = `
redis.call("ZADD", KEYS[1], ARGV[1], ARGV[2])
if ARGV[3] ~= "" then
  redis.call("SADD", KEYS[2], ARGV[3])
  redis.call("EXPIRE", KEYS[2], ARGV[7])
end
redis.call("ZADD", KEYS[3], ARGV[1], ARGV[2])
if ARGV[4] == "1" then
  redis.call("ZREMRANGEBYSCORE", KEYS[1], "-inf", ARGV[5])
  redis.call("ZREMRANGEBYSCORE", KEYS[3], "-inf", ARGV[8])
end
return {
  redis.call("ZCOUNT", KEYS[1], ARGV[6], "+inf"),
  redis.call("ZCOUNT", KEYS[3], ARGV[9], "+inf")
}
`;

export const PRESENCE_LEAVE_SCRIPT = `
if ARGV[2] ~= "" then
  redis.call("SREM", KEYS[2], ARGV[2])
end
local remaining = 0
if ARGV[2] ~= "" then
  remaining = redis.call("SCARD", KEYS[2])
end
if remaining == 0 then
  redis.call("ZREM", KEYS[1], ARGV[1])
  redis.call("DEL", KEYS[2])
end
redis.call("ZREMRANGEBYSCORE", KEYS[1], "-inf", ARGV[3])
return {
  redis.call("ZCOUNT", KEYS[1], ARGV[4], "+inf"),
  redis.call("ZCOUNT", KEYS[3], ARGV[5], "+inf")
}
`;

export const PRESENCE_SWEEP_SCRIPT = `
redis.call("ZREMRANGEBYSCORE", KEYS[1], "-inf", ARGV[1])
redis.call("ZREMRANGEBYSCORE", KEYS[2], "-inf", ARGV[3])
return {
  redis.call("ZCOUNT", KEYS[1], ARGV[2], "+inf"),
  redis.call("ZCOUNT", KEYS[2], ARGV[4], "+inf")
}
`;

export const ACTIVITY_RECORD_SCRIPT = `
redis.call("INCRBY", KEYS[1], ARGV[1])
redis.call("EXPIRE", KEYS[1], ARGV[3])
if ARGV[2] ~= "" then
  redis.call("SADD", KEYS[2], ARGV[2])
  redis.call("EXPIRE", KEYS[2], ARGV[3])
end
redis.call("SET", KEYS[3], "1", "EX", ARGV[3])
return redis.call("SCARD", KEYS[2])
`;

export const ACTIVITY_CLAIM_SCRIPT = `
local claimed = redis.call("SET", KEYS[1], "1", "NX", "PX", ARGV[1])
if not claimed then
  return { 0 }
end
return { 1 }
`;

export const ACTIVITY_TAKE_SCRIPT = `
local pending = tonumber(redis.call("GET", KEYS[1]) or "0")
local origins = redis.call("SMEMBERS", KEYS[2])
local origin_count = #origins
redis.call("DEL", KEYS[1], KEYS[2], KEYS[3])
local total = tonumber(redis.call("GET", KEYS[4]) or "0")
redis.call("ZREMRANGEBYSCORE", KEYS[6], "-inf", ARGV[2])
redis.call("ZREMRANGEBYSCORE", KEYS[8], "-inf", ARGV[4])
local online = redis.call("ZCOUNT", KEYS[6], ARGV[3], "+inf")
local recent = redis.call("ZCOUNT", KEYS[8], ARGV[5], "+inf")
local last_online = tonumber(redis.call("GET", KEYS[7]) or "-1")
local last_recent = tonumber(redis.call("GET", KEYS[9]) or "-1")
local capped = {}
for i = 1, math.min(origin_count, tonumber(ARGV[1])) do
  capped[i] = origins[i]
end
if pending <= 0 and online == last_online and recent == last_recent then
  return { pending, total, 0, origin_count, capped, online, 0, recent }
end
local seq = redis.call("INCR", KEYS[5])
redis.call("SET", KEYS[7], online)
redis.call("SET", KEYS[9], recent)
return { pending, total, seq, origin_count, capped, online, 1, recent }
`;

export const ACTIVITY_RELEASE_SCRIPT = `
redis.call("DEL", KEYS[1])
local dirty = redis.call("GET", KEYS[2])
local pending = tonumber(redis.call("GET", KEYS[3]) or "0")
if dirty or pending > 0 then
  return 1
end
return 0
`;
