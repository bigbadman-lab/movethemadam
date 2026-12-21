export const CLICK_BATCH_SCRIPT = `
local claimed = redis.call("SET", KEYS[2], "1", "NX", "EX", ARGV[2])
if not claimed then
  local current = redis.call("GET", KEYS[1])
  return { tonumber(current) or 0, 0, -1 }
end

local incr_ok, total = pcall(redis.call, "INCRBY", KEYS[1], ARGV[1])
if not incr_ok then
  redis.call("DEL", KEYS[2])
  return redis.error_reply("CLICK_INCREMENT_FAILED")
end

local online = -1
if ARGV[5] == "1" then
  redis.call("ZADD", KEYS[3], ARGV[4], ARGV[3])
  online = redis.call("ZCOUNT", KEYS[3], ARGV[6], "+inf")
end

return { total, 1, online }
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
if ARGV[3] == "1" then
  redis.call("ZREMRANGEBYSCORE", KEYS[1], "-inf", ARGV[4])
end
return redis.call("ZCOUNT", KEYS[1], ARGV[5], "+inf")
`;
