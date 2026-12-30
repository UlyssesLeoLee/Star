// SPDX-License-Identifier: MIT OR Apache-2.0
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { CredentialTab } from "../CredentialTab";
import { AgentCredentialStore } from "@/lib/agent/credentials";

describe("CredentialTab", () => {
  it("lists Alibaba Token Plan and mainstream providers, auto-fills env key, and supports custom provider", () => {
    const store = new AgentCredentialStore();
    render(<CredentialTab agentId="SA-01" store={store} />);

    const select = screen.getByTestId("credential-tab-kind") as HTMLSelectElement;
    const optionValues = Array.from(select.querySelectorAll("option")).map((o) => o.value);
    expect(optionValues).toContain("alibaba_token_plan");
    expect(optionValues).toContain("deepseek");
    expect(optionValues).toContain("zhipu_glm");
    expect(optionValues).toContain("moonshot_kimi");
    expect(optionValues).toContain("doubao_ark");
    expect(optionValues).toContain("openai");
    expect(optionValues).toContain("claude");
    expect(optionValues).toContain("ollama");
    expect(optionValues).toContain("custom");

    // Default selection is Alibaba Token Plan with DASHSCOPE_API_KEY pre-filled
    const envInput = screen.getByTestId("credential-tab-env-key") as HTMLInputElement;
    expect(select.value).toBe("alibaba_token_plan");
    expect(envInput.value).toBe("DASHSCOPE_API_KEY");

    // Switching provider updates recommended env key
    fireEvent.change(select, { target: { value: "deepseek" } });
    expect(envInput.value).toBe("DEEPSEEK_API_KEY");

    // Switching to custom exposes custom provider input and shows validation when empty
    fireEvent.change(select, { target: { value: "custom" } });
    expect(screen.getByTestId("credential-tab-custom-provider")).toBeTruthy();
    expect(envInput.value).toBe("");

    fireEvent.click(screen.getByTestId("credential-tab-add"));
    expect(screen.getByTestId("credential-tab-validation-error")).toBeTruthy();

    // Filling custom fields succeeds
    fireEvent.change(screen.getByTestId("credential-tab-custom-provider"), {
      target: { value: "MyGateway" },
    });
    fireEvent.change(envInput, { target: { value: "MY_GATEWAY_KEY" } });
    fireEvent.click(screen.getByTestId("credential-tab-add"));

    expect(screen.getByTestId("credential-tab-item-custom")).toBeTruthy();
    expect(screen.getByText("MyGateway")).toBeTruthy();
  });
});
