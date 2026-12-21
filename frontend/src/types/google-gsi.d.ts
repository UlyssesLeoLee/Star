export type GoogleCredentialResponse = { credential?: string };

export type GoogleIdentityApi = {
  initialize: (options: {
    client_id: string;
    callback: (response: GoogleCredentialResponse) => void;
    auto_select?: boolean;
  }) => void;
  renderButton: (
    target: HTMLElement,
    options: {
      theme: "outline";
      size: "large";
      text: "continue_with";
      width: number;
      locale?: string;
    },
  ) => void;
};

declare global {
  interface Window {
    google?: { accounts: { id: GoogleIdentityApi } };
  }
}
