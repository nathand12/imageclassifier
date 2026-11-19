import { useState } from "react";
import type { Bird } from "../types";


type SideTabProps = {
    currentId:String,
    birds: Bird[],
    onSelect: (id: String) => void;
}
export function SideTab ({currentId,birds,onSelect}: SideTabProps) {

    const [birdList,setBirdList] = useState<Bird[]>(birds)

    return (
        <nav>
            {birds.map(a => )}

        </nav>
    )
}