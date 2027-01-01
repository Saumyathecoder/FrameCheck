// Exercise the actual detector and embedding models using synthetic faces as a camera stream.
export async function synthetic(page) {
  await page.addInitScript(() => {
    window.person = 0;
    window.streams = [];
    Object.defineProperty(navigator, "mediaDevices", {
      value: {
        async getUserMedia() {
          const c = document.createElement("canvas");
          c.width = c.height = 520;
          const ctx = c.getContext("2d"),
            img = new Image();
          img.src = "./assets/examples.webp";
          await img.decode();
          const paint = () => {
            ctx.fillStyle = "#ddd";
            ctx.fillRect(0, 0, 520, 520);
            if (window.person === -2) {
              ctx.drawImage(img, 0, 0, 450, 450, 0, 130, 258, 258);
              ctx.drawImage(img, 450, 0, 450, 450, 262, 130, 258, 258);
            }
            if (window.person >= 0)
              ctx.drawImage(
                img,
                (window.person % 2) * 450,
                Math.floor(window.person / 2) * 450,
                450,
                450,
                65,
                65,
                390,
                390,
              );
          };
          paint();
          const stream = c.captureStream(15);
          window.streams.push(stream);
          const timer = setInterval(() => {
            if (stream.active) paint();
            else clearInterval(timer);
          }, 70);
          return stream;
        },
      },
    });
  });
}
