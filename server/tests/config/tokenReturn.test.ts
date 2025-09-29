import { beforeEach, describe, expect, it } from "bun:test";

const resetEnv = () => {
  delete process.env.KAS_ADMIN_RETURN_ADDRESS;
  delete process.env.TOKEN_RETURN_MIN_AMOUNT;
};

describe("tokenReturn config", () => {
  beforeEach(() => {
    resetEnv();
  });

  it("loads and caches configuration", async () => {
    process.env.KAS_ADMIN_RETURN_ADDRESS = "GA5ZSE7YJMXHY256YMGNZLXZSKH7N6D2CJYZ7RUTPOVRZEBPH3E6XJQQ";
    process.env.TOKEN_RETURN_MIN_AMOUNT = "1.5000000";

    const module = await import(`../../config/tokenReturn.ts?ts=${Date.now()}`);
    const { getTokenReturnConfig, getTokenReturnMinimumAmountMinimal, getTokenReturnAdminAddress, resetTokenReturnConfigCache } = module;

    const config = getTokenReturnConfig();
    expect(config.adminReturnAddress).toBe(process.env.KAS_ADMIN_RETURN_ADDRESS);
    expect(config.minimumAmountKas).toBe("1.5000000");
    expect(getTokenReturnAdminAddress()).toBe(process.env.KAS_ADMIN_RETURN_ADDRESS);
    expect(getTokenReturnMinimumAmountMinimal()).toBe("15000000");

    // mutate env, config should stay cached
    process.env.TOKEN_RETURN_MIN_AMOUNT = "2.0000000";
    expect(getTokenReturnConfig().minimumAmountKas).toBe("1.5000000");

    resetTokenReturnConfigCache();
    expect(getTokenReturnConfig().minimumAmountKas).toBe("2.0000000");
  });

  it("throws when configuration is invalid", async () => {
    const module = await import(`../../config/tokenReturn.ts?ts=${Date.now()}`);
    const { getTokenReturnConfig, resetTokenReturnConfigCache } = module;

    resetTokenReturnConfigCache();
    expect(() => getTokenReturnConfig()).toThrowError();

    process.env.KAS_ADMIN_RETURN_ADDRESS = "INVALID";
    process.env.TOKEN_RETURN_MIN_AMOUNT = "abc";
    resetTokenReturnConfigCache();
    expect(() => getTokenReturnConfig()).toThrowError();
  });
});

