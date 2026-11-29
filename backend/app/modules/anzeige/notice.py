"""Szenenart der Anzeige selbst: freier Hinweis (`notice`), gehört zu keiner anderen App."""

from typing import Annotated, Any, Literal

from pydantic import Field

from app.modules.anzeige.scenes import (
    Context,
    FeedSceneBase,
    Pages,
    SceneBase,
    SceneProvider,
    Title,
)


class NoticeScene(SceneBase):
    """Freier Hinweis, z. B. „Siegerehrung um 15:30 Uhr“."""

    kind: Literal["notice"]
    heading: Title
    text: Annotated[str, Field(max_length=2000)] = ""


class FeedNoticeScene(FeedSceneBase):
    kind: Literal["notice"]
    heading: str
    text: str


async def build_notice(context: Context, scene: Any, pages: Pages) -> None:
    """Ein Hinweis steht immer da, auch ohne Turnier."""
    assert isinstance(scene, NoticeScene)
    pages.scenes.append(
        FeedNoticeScene(
            kind="notice",
            scene_id=scene.id,
            seconds=scene.seconds,
            title=scene.title or scene.heading,
            part=0,
            parts=0,
            heading=scene.heading,
            text=scene.text,
        )
    )


PROVIDERS = (
    SceneProvider(
        kind="notice",
        app="anzeige",
        config_model=NoticeScene,
        feed_model=FeedNoticeScene,
        build=build_notice,
        title_default="Hinweis",
    ),
)
