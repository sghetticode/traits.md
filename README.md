# TRAITS.md

## Let your agent get acquainted with you

*Traits* help your agent adapt to you, by using results from a trait test to generate a description
of your personality. Read on to learn how it works and for steps to use your trait data effectively.

### How the test works

This trait test is a 50-item IPIP representation of the Goldberg (1992) markers for the "Big Five"
personality traits (extraversion, agreeableness, conscientiousness, emotional stability, and
intellect/imagination). Test results are determined by your ratings of statements that measure where
you're positioned within each factor range. Your scores are passed to a
[local model](https://huggingface.co/onnx-community/LFM3-1.7B-ONNX) running in the browser to
generate a description of your personality.

### Using traits with an agent

Your TRAITS.md file is specific to you and contains data about your personality. Start by saving it
to an agents folder in your home directory (~/.agents), then point to it in a global AGENTS.md file.
This allows agents you're working with to access and use your trait data in an effort to shape its
interactions with you to your personality.
