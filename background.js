chrome.runtime.onMessage.addListener((message) => {
    console.log("Received message:", message);

    if (message.type === "leetcode") {
        chrome.action.setIcon({
            path: {
                16: "icons/iconcolor.png",
                32: "icons/iconcolor.png"
            }
        });
    }

    if (message.type === "not-leetcode") {
        chrome.action.setIcon({
            path: {
                16: "icons/icongray.png",
                32: "icons/icongray.png"
            }
        });
    }
});