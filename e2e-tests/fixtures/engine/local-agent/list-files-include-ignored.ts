import type { LocalAgentFixture } from "../../../../testing/fake-llm-server/localAgentTypes";

export const fixture: LocalAgentFixture = {
  description: "List files including ignored .triad files",
  turns: [
    {
      text: "I'll list all files including the ignored .triad directory for you.",
      toolCalls: [
        {
          name: "list_files",
          args: {
            directory: ".triad",
            recursive: true,
            include_ignored: true,
          },
        },
      ],
    },
    {
      text: "Here are the ignored .triad files.",
    },
  ],
};
