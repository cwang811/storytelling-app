import os
import re
from flask import Flask, render_template, request, jsonify, Response
import anthropic
import urllib.request
import urllib.parse
from dotenv import load_dotenv

load_dotenv(override=True)

app = Flask(__name__)
client = anthropic.Anthropic(api_key=os.getenv("ANTHROPIC_API_KEY"))

SENSITIVE_WORDS = [
    # Violence
    "kill", "murder", "death", "dead", "blood", "weapon", "gun", "bomb",
    "fight", "punch", "stab", "shoot", "attack", "hurt", "harm", "brutal",
    # Adult content
    "sex", "sexy", "naked", "nude", "porn",
    # Profanity
    "damn", "hell", "crap", "shit", "fuck", "ass", "bitch", "bastard", "cuss",
    # Substances
    "drug", "alcohol", "beer", "wine", "vodka", "cigarette", "weed",
    # Other
    "hate", "racist", "suicide", "terror", "evil", "demon",
]


def check_sensitive_words(text):
    """Return list of sensitive words found in text."""
    found = []
    text_lower = text.lower()
    for word in SENSITIVE_WORDS:
        pattern = r"\b" + re.escape(word) + r"\b"
        if re.search(pattern, text_lower):
            found.append(word)
    return found


def mask_sensitive_words(text, words):
    """Replace sensitive words with asterisks."""
    for word in words:
        pattern = re.compile(r"\b" + re.escape(word) + r"\b", re.IGNORECASE)
        text = pattern.sub("*" * len(word), text)
    return text


def call_claude(keywords):
    prompt = (
        f"You are a creative children's storyteller. Write an engaging, age-appropriate story "
        f"of approximately 500 words for children aged 4-10.\n\n"
        f"The story must be inspired by these keywords: {keywords}\n\n"
        f"Requirements:\n"
        f"- Use simple, fun vocabulary suitable for young children\n"
        f"- Include a positive moral or lesson\n"
        f"- Be imaginative, colorful, and exciting\n"
        f"- No violence, adult content, or scary themes\n"
        f"- End with a happy conclusion\n\n"
        f"Respond in this exact format:\n"
        f"TITLE: <a short, fun story title>\n"
        f"IMAGE: <a short image prompt for a children's book illustration, 10-15 words, describing the main scene>\n"
        f"STORY:\n<the full story text>"
    )
    message = client.messages.create(
        model="claude-haiku-4-5-20251001",
        max_tokens=1200,
        messages=[{"role": "user", "content": prompt}],
    )
    raw = message.content[0].text

    title = "A Magical Story"
    image_prompt = keywords
    story = raw

    lines = raw.split("\n")
    story_lines = []
    in_story = False
    for line in lines:
        if line.startswith("TITLE:"):
            title = line.replace("TITLE:", "").strip()
        elif line.startswith("IMAGE:"):
            image_prompt = line.replace("IMAGE:", "").strip()
        elif line.startswith("STORY:"):
            in_story = True
        elif in_story:
            story_lines.append(line)

    if story_lines:
        story = "\n".join(story_lines).strip()

    return title, story, image_prompt


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/image-proxy")
def image_proxy():
    prompt = request.args.get("prompt", "cute children story illustration")
    seed = request.args.get("seed", "1")
    full_prompt = f"{prompt}, children's book illustration, cute, colorful, soft watercolor, whimsical"
    url = (
        f"https://image.pollinations.ai/prompt/{urllib.parse.quote(full_prompt)}"
        f"?width=700&height=400&nologo=true&seed={seed}"
    )
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=30) as resp:
            data = resp.read()
            content_type = resp.headers.get("Content-Type", "image/jpeg")
            return Response(data, content_type=content_type)
    except Exception:
        return Response(status=502)


@app.route("/generate", methods=["POST"])
def generate():
    data = request.get_json()
    keywords = data.get("keywords", "").strip()

    if not keywords:
        return jsonify({"error": "Please enter some keywords first."}), 400

    if len(keywords) > 200:
        return jsonify({"error": "Keywords are too long. Please keep it under 200 characters."}), 400

    # Filter keywords first
    keyword_issues = check_sensitive_words(keywords)
    if keyword_issues:
        return jsonify({"error": "Your keywords contain inappropriate content. Please try different words."}), 400

    # Try up to 2 times to get a clean story
    try:
        for attempt in range(2):
            title, story, image_prompt = call_claude(keywords)
            found = check_sensitive_words(story)
            if not found:
                return jsonify({"title": title, "story": story, "image_prompt": image_prompt})
            if attempt == 1:
                story = mask_sensitive_words(story, found)
                return jsonify({"title": title, "story": story, "image_prompt": image_prompt,
                                "warning": "Some content was filtered for child safety."})
    except anthropic.AuthenticationError:
        return jsonify({"error": "API key is invalid. Please check your .env file."}), 500
    except anthropic.BadRequestError as e:
        if "credit balance" in str(e):
            return jsonify({"error": "API credit balance is too low. Please top up at console.anthropic.com/settings/billing."}), 500
        return jsonify({"error": "API request failed. Please try again."}), 500
    except Exception as e:
        return jsonify({"error": f"An unexpected error occurred: {str(e)}"}), 500

    return jsonify({"title": title, "story": story, "image_prompt": image_prompt})


if __name__ == "__main__":
    app.run(debug=True)
