# Iron Interface

An interactive 3D particle visualization controlled through hand gestures and voice.

[Live Demo](https://iron-interface-fork.vercel.app/) | [Original Project](https://github.com/collidingScopes/iron-interface)

<img src="assets/siteOGImage.png">

## Features

- Control the camera with your hands
- Right hand: pinch to zoom in/out
- Left hand: rotate to orbit the camera
- Speak to change to a new pattern ("Jarvis, change to a sphere")
- Upload music to drive particle motion, camera distance, and beat-based pattern changes
- Select patterns directly with the pointer or arrow keys

## Technology

Built with Three.js, MediaPipe Hand Tracking, and Web Speech API.

## Local Development

This is a static browser app. Run it from localhost so webcam and microphone
permissions work as expected:

```bash
python3 -m http.server 4173
```

Then open http://localhost:4173.

The fork currently defaults to 20,000 particles, with a GUI control that can
push the field up to 50,000 particles depending on the machine/browser.

## Related Projects

You might also like some of my other open source projects:

- [Threejs shape creator](https://collidingScopes.github.io/shape-creator-tutorial) - create / control 3D shapes with threejs and MediaPipe computer vision
- [Threejs hand tracking tutorial](https://collidingScopes.github.io/threejs-handtracking-101) - Basic hand tracking setup with threejs and MediaPipe computer vision
- [Particular Drift](https://collidingScopes.github.io/particular-drift) - Turn photos into flowing particle animations
- [Liquid Logo](https://collidingScopes.github.io/liquid-logo) - Transform logos and icons into liquid metal animations
- [Video-to-ASCII](https://collidingScopes.github.io/ascii) - Convert videos into ASCII pixel art

## Contact

- Instagram: [@stereo.drift](https://www.instagram.com/stereo.drift/)
- Twitter/X: [@measure_plan](https://x.com/measure_plan)
- Email: [stereodriftvisuals@gmail.com](mailto:stereodriftvisuals@gmail.com)
- GitHub: [collidingScopes](https://github.com/collidingScopes)

## Donations

If you found this tool useful, feel free to buy me a coffee. 

My name is Alan, and I enjoy building open source software for computer vision, games, and more. This would be much appreciated during late-night coding sessions!

[![Buy Me A Coffee](https://www.buymeacoffee.com/assets/img/custom_images/yellow_img.png)](https://www.buymeacoffee.com/stereoDrift)
